import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BusinessType, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { matchesWorkflowCondition } from "./conditions";
import { resolveNodeDecision } from "./approval-decision";
import { NotificationService } from "../notifications/notification.service";

type Condition = { field: string; operator?: "EQ"|"NE"|"GT"|"GTE"|"LT"|"LTE"|"IN"; value: string|number|string[] };
type WorkflowNode = {
  key: string;
  name: string;
  approverType: "DIRECT_MANAGER"|"DEPARTMENT_MANAGER"|"EMPLOYEE"|"ROLE";
  approverValue?: string;
  mode?: "SERIAL"|"ALL"|"ANY";
  when?: Condition;
  ccEmployeeIds?: string[];
};
type BusinessContext = Record<string, string|number|null>;

@Injectable()
export class ApprovalEngineService {
  constructor(private prisma: PrismaService, private notifications: NotificationService) {}

  async start(tx: Prisma.TransactionClient, organizationId: string, employeeId: string, businessType: BusinessType, businessId: string) {
    const definition = await tx.workflowDefinition.findFirst({ where: { organizationId, businessType, enabled: true }, orderBy: { version: "desc" } });
    const nodes = (definition?.nodes as unknown as WorkflowNode[]|undefined) || [
      { key: "manager", name: "直属主管", approverType: "DIRECT_MANAGER", mode: "SERIAL" }
    ];
    if (!nodes.length) throw new BadRequestException("审批流程没有审批节点");
    const instance = await tx.workflowInstance.create({
      data: { businessType, businessId, definitionId: definition?.id, definitionVersion: definition?.version, snapshot: nodes as unknown as Prisma.InputJsonValue, currentNodeIndex: 0 }
    });
    const activated = await this.activateNextNode(tx, instance.id, organizationId, employeeId, businessType, businessId, nodes, 0);
    if (!activated) throw new BadRequestException("审批流程未匹配任何可执行审批节点");
    await this.notifications.create(tx, employeeId, {
      type: "APPLICATION_SUBMITTED",
      title: "申请已提交",
      content: businessType === BusinessType.LEAVE ? "请假申请已提交，等待审批处理" : "加班申请已提交，等待审批处理",
      businessType,
      businessId
    });
    return instance;
  }

  async listMyTasks(employeeId: string) {
    const tasks = await this.prisma.approvalTask.findMany({
      where: { assigneeId: employeeId, status: "PENDING", instance: { status: "PENDING" } },
      include: { instance: true }, orderBy: { createdAt: "asc" }
    });
    return Promise.all(tasks.map(async task => {
      const application = task.instance.businessType === "OVERTIME"
        ? await this.prisma.overtimeApplication.findUnique({ where: { id: task.instance.businessId }, include: { employee: { select: { id: true, name: true, employeeNo: true, department: { select: { id: true, name: true } } } } } })
        : await this.prisma.leaveApplication.findUnique({ where: { id: task.instance.businessId }, include: { employee: { select: { id: true, name: true, employeeNo: true, department: { select: { id: true, name: true } } } } } });
      return { ...task, application };
    }));
  }

  async listMyCc(employeeId: string) {
    const records = await this.prisma.workflowCc.findMany({
      where: { employeeId }, include: { instance: true }, orderBy: { createdAt: "desc" }, take: 100
    });
    return Promise.all(records.map(async record => {
      const application = record.instance.businessType === "OVERTIME"
        ? await this.prisma.overtimeApplication.findUnique({ where: { id: record.instance.businessId } })
        : await this.prisma.leaveApplication.findUnique({ where: { id: record.instance.businessId } });
      return { ...record, application };
    }));
  }

  async actForBusiness(type: BusinessType, businessId: string, taskId: string|undefined, actorId: string, decision: "APPROVE"|"REJECT", comment: string) {
    const instance = await this.prisma.workflowInstance.findFirst({
      where: { businessType: type, businessId, status: "PENDING" },
      include: { tasks: { where: { status: "PENDING" } } }
    });
    if (!instance) throw new NotFoundException("未找到待审批流程");
    const task = taskId
      ? instance.tasks.find(item => item.id === taskId)
      : instance.tasks.find(item => item.assigneeId === actorId);
    if (!task) throw new ForbiddenException("当前账号没有此申请的待办审批任务");
    return this.actTask(task.id, actorId, decision, comment);
  }

  async actTask(taskId: string, actorId: string, decision: "APPROVE"|"REJECT", comment: string) {
    if (decision === "REJECT" && !comment.trim()) throw new BadRequestException("驳回时必须填写原因");
    return this.prisma.$transaction(async tx => {
      const initial = await tx.approvalTask.findUnique({ where: { id: taskId }, include: { instance: true } });
      if (!initial) throw new NotFoundException("审批任务不存在");
      await tx.$queryRawUnsafe('SELECT "id" FROM "WorkflowInstance" WHERE "id" = $1 FOR UPDATE', initial.instanceId);
      const task = await tx.approvalTask.findUnique({ where: { id: taskId }, include: { instance: true } });
      if (!task || task.status !== "PENDING" || task.instance.status !== "PENDING") throw new BadRequestException("该审批任务已处理");
      if (task.assigneeId !== actorId) throw new ForbiddenException("只有当前审批人可以处理该任务");
      const nodes = task.instance.snapshot as unknown as WorkflowNode[];
      const activeNode = nodes[task.nodeIndex];
      if (!activeNode) throw new BadRequestException("审批节点快照无效");

      await tx.approvalTask.update({ where: { id: taskId }, data: { status: decision === "APPROVE" ? "APPROVED" : "REJECTED", comment, actedAt: new Date() } });
      const currentNodeTasks = { instanceId: task.instanceId, nodeIndex: task.nodeIndex, status: "PENDING" as const };
      const pendingAfterAction = await tx.approvalTask.count({ where: currentNodeTasks });
      const nodeDecision = resolveNodeDecision(activeNode.mode, decision, pendingAfterAction);
      if (nodeDecision.cancelPending) {
        await tx.approvalTask.updateMany({ where: currentNodeTasks, data: { status: "CANCELLED" } });
      }

      if (nodeDecision.waitingForOthers) {
        await tx.auditLog.create({ data: { actorId, action: "WORKFLOW_NODE_WAITING", entityType: task.instance.businessType, entityId: task.instance.businessId, detail: { taskId, comment, mode: activeNode.mode, waitingForOtherApprovers: true } } });
        return { success: true, decision, waitingForOtherApprovers: true };
      }

      if (nodeDecision.reject) {
        await tx.approvalTask.updateMany({ where: { instanceId: task.instanceId, status: "PENDING" }, data: { status: "CANCELLED" } });
        await tx.workflowInstance.update({ where: { id: task.instanceId }, data: { status: "REJECTED", completedAt: new Date() } });
        await this.updateBusinessStatus(tx, task.instance.businessType, task.instance.businessId, "REJECTED", comment);
        if (task.instance.businessType === "LEAVE") {
          await this.releaseLeaveAllocations(tx, task.instance.businessId);
          await this.releaseAnnualLeaveAllocations(tx, task.instance.businessId);
        }
        const applicantId = await this.getApplicantId(tx, task.instance.businessType, task.instance.businessId);
        await this.notifications.create(tx, applicantId, {
          type: "APPLICATION_REJECTED", title: "申请已驳回", content: comment || "审批未通过",
          businessType: task.instance.businessType, businessId: task.instance.businessId
        });
      } else {
        const applicantId = await this.getApplicantId(tx, task.instance.businessType, task.instance.businessId);
        const employee = await tx.employee.findUnique({ where: { id: applicantId } });
        if (!employee) throw new NotFoundException("申请员工不存在");
        const activated = await this.activateNextNode(tx, task.instanceId, employee.organizationId, applicantId, task.instance.businessType, task.instance.businessId, nodes, task.nodeIndex + 1);
        if (!activated) {
          await tx.workflowInstance.update({ where: { id: task.instanceId }, data: { status: "APPROVED", completedAt: new Date() } });
          await this.updateBusinessStatus(tx, task.instance.businessType, task.instance.businessId, "APPROVED", comment);
          if (task.instance.businessType === "LEAVE") {
            await this.consumeLeaveAllocations(tx, task.instance.businessId);
            await this.consumeAnnualLeaveAllocations(tx, task.instance.businessId);
          }
          await this.notifications.create(tx, applicantId, {
            type: "APPLICATION_APPROVED", title: "申请已批准",
            content: task.instance.businessType === BusinessType.LEAVE ? "请假申请已完成审批" : "加班申请已完成审批",
            businessType: task.instance.businessType, businessId: task.instance.businessId
          });
        }
      }
      await tx.auditLog.create({ data: { actorId, action: "WORKFLOW_" + decision, entityType: task.instance.businessType, entityId: task.instance.businessId, detail: { taskId, comment } } });
      return { success: true, decision, waitingForOtherApprovers: false };
    });
  }

  async transferTask(taskId: string, actorId: string, targetEmployeeId: string, comment: string) {
    if (!comment.trim()) throw new BadRequestException("转交时必须填写原因");
    return this.prisma.$transaction(async tx => {
      const initial = await tx.approvalTask.findUnique({ where: { id: taskId }, include: { instance: true } });
      if (!initial) throw new NotFoundException("待办审批任务不存在");
      await tx.$queryRawUnsafe('SELECT "id" FROM "WorkflowInstance" WHERE "id" = $1 FOR UPDATE', initial.instanceId);
      const task = await tx.approvalTask.findUnique({ where: { id: taskId }, include: { instance: true } });
      if (!task || task.status !== "PENDING" || task.instance.status !== "PENDING") throw new NotFoundException("待办审批任务不存在");
      if (task.assigneeId !== actorId) throw new ForbiddenException("只有当前审批人可以转交");
      if (targetEmployeeId === actorId) throw new BadRequestException("不能转交给自己");
      const applicantId = await this.getApplicantId(tx, task.instance.businessType, task.instance.businessId);
      const applicant = await tx.employee.findUnique({ where: { id: applicantId } });
      if (targetEmployeeId === applicantId) throw new BadRequestException("不能将审批任务转交给申请人");
      const target = await tx.employee.findFirst({ where: { id: targetEmployeeId, organizationId: applicant?.organizationId, status: "ACTIVE" } });
      if (!target) throw new BadRequestException("转交对象不存在或已停用");
      await tx.approvalTask.update({ where: { id: taskId }, data: { delegatedFromId: actorId, assigneeId: targetEmployeeId, comment } });
      await tx.auditLog.create({ data: { actorId, action: "WORKFLOW_TRANSFER", entityType: task.instance.businessType, entityId: task.instance.businessId, detail: { taskId, to: targetEmployeeId, comment } } });
      await this.notifications.create(tx, targetEmployeeId, {
        type: "APPROVAL_REQUIRED", title: "收到转交的审批任务", content: "审批任务已转交给你：" + comment,
        businessType: task.instance.businessType, businessId: task.instance.businessId
      });
      await this.notifications.create(tx, actorId, {
        type: "APPROVAL_TRANSFERRED", title: "审批任务已转交", content: "任务已转交给新的审批人",
        businessType: task.instance.businessType, businessId: task.instance.businessId
      });
      return { success: true, assigneeId: targetEmployeeId };
    });
  }

  async withdraw(tx: Prisma.TransactionClient, type: BusinessType, businessId: string) {
    const found = await tx.workflowInstance.findFirst({ where: { businessType: type, businessId, status: "PENDING" } });
    if (!found) return false;
    await tx.$queryRawUnsafe('SELECT "id" FROM "WorkflowInstance" WHERE "id" = $1 FOR UPDATE', found.id);
    const instance = await tx.workflowInstance.findFirst({ where: { id: found.id, status: "PENDING" } });
    if (!instance) return false;
    const pendingTasks = await tx.approvalTask.findMany({ where: { instanceId: instance.id, status: "PENDING" }, select: { assigneeId: true } });
    await this.notifications.createMany(tx, pendingTasks.map(item => item.assigneeId), {
      type: "APPROVAL_CANCELLED", title: "审批任务已撤回", content: "申请人已撤回申请，当前审批任务已取消",
      businessType: type, businessId
    });
    await tx.approvalTask.updateMany({ where: { instanceId: instance.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    await tx.workflowInstance.update({ where: { id: instance.id }, data: { status: "WITHDRAWN", completedAt: new Date() } });
    return true;
  }

  private async activateNextNode(tx: Prisma.TransactionClient, instanceId: string, orgId: string, applicantId: string, type: BusinessType, businessId: string, nodes: WorkflowNode[], fromIndex: number): Promise<boolean> {
    const context = await this.getBusinessContext(tx, type, businessId);
    for (let index = fromIndex; index < nodes.length; index++) {
      const node = nodes[index];
      if (node.when && !this.matchesCondition(context, node.when)) continue;
      const approverIds = await this.resolveApprovers(tx, orgId, applicantId, node);
      const groupId = instanceId + ":" + index;
      await tx.workflowInstance.update({ where: { id: instanceId }, data: { currentNodeIndex: index } });
      await tx.approvalTask.createMany({ data: approverIds.map(assigneeId => ({
        instanceId, nodeIndex: index, groupId, nodeKey: node.key, nodeName: node.name, assigneeId
      })) });
      await this.notifications.createMany(tx, approverIds, {
        type: "APPROVAL_REQUIRED", title: "收到新的审批待办",
        content: (type === BusinessType.LEAVE ? "请假" : "加班") + "申请需要你审批：" + node.name,
        businessType: type, businessId
      });
      const ccIds = [...new Set(node.ccEmployeeIds || [])].filter(id => !approverIds.includes(id));
      if (ccIds.length) {
        const validCc = await tx.employee.findMany({ where: { id: { in: ccIds }, organizationId: orgId, status: "ACTIVE" }, select: { id: true } });
        if (validCc.length) {
          await tx.workflowCc.createMany({ data: validCc.map(item => ({ instanceId, employeeId: item.id })), skipDuplicates: true });
          await this.notifications.createMany(tx, validCc.map(item => item.id), {
            type: "APPLICATION_CC", title: "收到申请抄送",
            content: (type === BusinessType.LEAVE ? "请假" : "加班") + "申请已抄送给你：" + node.name,
            businessType: type, businessId
          });
        }
      }
      return true;
    }
    return false;
  }

  private async resolveApprovers(tx: Prisma.TransactionClient, orgId: string, employeeId: string, node: WorkflowNode): Promise<string[]> {
    const applicant = await tx.employee.findUnique({ where: { id: employeeId }, include: { department: true } });
    if (!applicant) throw new NotFoundException("申请员工不存在");
    let candidates: string[] = [];
    if (node.approverType === "DIRECT_MANAGER" && applicant.managerId) candidates = [applicant.managerId];
    if (node.approverType === "DEPARTMENT_MANAGER" && applicant.department.managerEmployeeId) candidates = [applicant.department.managerEmployeeId];
    if (node.approverType === "EMPLOYEE" && node.approverValue) candidates = node.approverValue.split(",").map(value => value.trim()).filter(Boolean);
    if (node.approverType === "ROLE" && node.approverValue) {
      const holders = await tx.employee.findMany({
        where: { organizationId: orgId, status: "ACTIVE", id: { not: employeeId }, roles: { some: { role: { name: node.approverValue } } } },
        select: { id: true }, orderBy: { createdAt: "asc" }
      });
      candidates = holders.map(holder => holder.id);
    }
    const active = candidates.length ? await tx.employee.findMany({
      where: { id: { in: candidates, not: employeeId }, organizationId: orgId, status: "ACTIVE" },
      select: { id: true }, orderBy: { createdAt: "asc" }
    }) : [];
    if (active.length) {
      if (node.mode === "ALL" || node.mode === "ANY") return [...new Set(active.map(item => item.id))];
      return [active[0].id];
    }
    const hr = await tx.employee.findFirst({
      where: { organizationId: orgId, status: "ACTIVE", id: { not: employeeId }, roles: { some: { role: { name: "HR" } } } },
      select: { id: true }, orderBy: { createdAt: "asc" }
    });
    const admin = hr ? null : await tx.employee.findFirst({
      where: { organizationId: orgId, status: "ACTIVE", id: { not: employeeId }, roles: { some: { role: { name: "ADMIN" } } } },
      select: { id: true }, orderBy: { createdAt: "asc" }
    });
    const fallback = hr?.id || admin?.id;
    if (fallback) return [fallback];
    throw new BadRequestException("审批节点 " + node.name + " 未找到有效审批人，也未配置 HR/管理员兜底");
  }

  private async getBusinessContext(tx: Prisma.TransactionClient, type: BusinessType, id: string): Promise<BusinessContext> {
    if (type === "OVERTIME") {
      const row = await tx.overtimeApplication.findUnique({ where: { id }, include: { employee: true } });
      if (!row) throw new NotFoundException("加班申请不存在");
      return { expectedMinutes: row.expectedMinutes, dayType: row.dayType, project: row.project, departmentId: row.employee.departmentId, organizationId: row.employee.organizationId };
    }
    const row = await tx.leaveApplication.findUnique({ where: { id }, include: { employee: true } });
    if (!row) throw new NotFoundException("请假申请不存在");
    return { requestedMinutes: row.requestedMinutes, leaveType: row.leaveType, departmentId: row.employee.departmentId, organizationId: row.employee.organizationId };
  }

  private matchesCondition(context: BusinessContext, condition: Condition): boolean {
    return matchesWorkflowCondition(context, condition);
  }

  private async getApplicantId(tx: Prisma.TransactionClient, type: BusinessType, id: string) {
    if (type === "OVERTIME") {
      const row = await tx.overtimeApplication.findUnique({ where: { id }, select: { employeeId: true } });
      if (!row) throw new NotFoundException("加班申请不存在");
      return row.employeeId;
    }
    const row = await tx.leaveApplication.findUnique({ where: { id }, select: { employeeId: true } });
    if (!row) throw new NotFoundException("请假申请不存在");
    return row.employeeId;
  }

  private async updateBusinessStatus(tx: Prisma.TransactionClient, type: BusinessType, id: string, status: "APPROVED"|"REJECTED", comment: string) {
    if (type === "OVERTIME") await tx.overtimeApplication.update({ where: { id }, data: { status, approvalComment: comment } });
    else await tx.leaveApplication.update({ where: { id }, data: { status, decisionComment: comment } });
  }

  private async releaseLeaveAllocations(tx: Prisma.TransactionClient, leaveId: string) {
    const allocations = await tx.compTimeAllocation.findMany({ where: { leaveId, status: "RESERVED" }, include: { lot: true } });
    for (const item of allocations) {
      await tx.compTimeLot.update({ where: { id: item.lotId }, data: { reservedMinutes: { decrement: item.minutes } } });
      await tx.compTimeAllocation.update({ where: { id: item.id }, data: { status: "RELEASED" } });
      await tx.compTimeLedger.create({ data: { employeeId: item.lot.employeeId, lotId: item.lotId, leaveId, type: "RELEASE", minutes: item.minutes, note: "请假被驳回，释放冻结额度" } });
    }
  }


  private async releaseAnnualLeaveAllocations(tx: Prisma.TransactionClient, leaveId: string) {
    const reservations = await tx.annualLeaveLedger.findMany({ where: { leaveId, type: "RESERVE" } });
    const completed = await tx.annualLeaveLedger.findMany({ where: { leaveId, type: { in: ["RELEASE", "DEBIT"] } }, select: { balanceId: true } });
    const completedIds = new Set(completed.map(item => item.balanceId));
    for (const item of reservations) {
      if (completedIds.has(item.balanceId)) continue;
      await tx.annualLeaveBalance.update({ where: { id: item.balanceId }, data: { reservedMinutes: { decrement: item.minutes } } });
      await tx.annualLeaveLedger.create({ data: { employeeId: item.employeeId, balanceId: item.balanceId, leaveId, type: "RELEASE", minutes: item.minutes, note: "请假被驳回，释放年假冻结额度" } });
    }
  }

  private async consumeAnnualLeaveAllocations(tx: Prisma.TransactionClient, leaveId: string) {
    const reservations = await tx.annualLeaveLedger.findMany({ where: { leaveId, type: "RESERVE" } });
    const completed = await tx.annualLeaveLedger.findMany({ where: { leaveId, type: { in: ["RELEASE", "DEBIT"] } }, select: { balanceId: true } });
    const completedIds = new Set(completed.map(item => item.balanceId));
    for (const item of reservations) {
      if (completedIds.has(item.balanceId)) continue;
      await tx.annualLeaveBalance.update({ where: { id: item.balanceId }, data: { reservedMinutes: { decrement: item.minutes }, consumedMinutes: { increment: item.minutes } } });
      await tx.annualLeaveLedger.create({ data: { employeeId: item.employeeId, balanceId: item.balanceId, leaveId, type: "DEBIT", minutes: item.minutes, note: "年假审批通过，扣减年假额度" } });
    }
  }

  private async consumeLeaveAllocations(tx: Prisma.TransactionClient, leaveId: string) {
    const allocations = await tx.compTimeAllocation.findMany({ where: { leaveId, status: "RESERVED" }, include: { lot: true } });
    for (const item of allocations) {
      await tx.compTimeLot.update({ where: { id: item.lotId }, data: { reservedMinutes: { decrement: item.minutes }, consumedMinutes: { increment: item.minutes } } });
      await tx.compTimeAllocation.update({ where: { id: item.id }, data: { status: "CONSUMED" } });
      await tx.compTimeLedger.create({ data: { employeeId: item.lot.employeeId, lotId: item.lotId, leaveId, type: "DEBIT", minutes: item.minutes, note: "调休审批通过，扣减加班额度" } });
    }
  }
}
