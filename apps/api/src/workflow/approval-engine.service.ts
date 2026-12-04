import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BusinessType, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { matchesWorkflowCondition } from "./conditions";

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
  constructor(private prisma: PrismaService) {}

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
      let shouldAdvance = true;
      let shouldReject = false;
      const currentNodeTasks = { instanceId: task.instanceId, nodeIndex: task.nodeIndex, status: "PENDING" as const };

      if (activeNode.mode === "ANY") {
        if (decision === "APPROVE") {
          await tx.approvalTask.updateMany({ where: currentNodeTasks, data: { status: "CANCELLED" } });
        } else {
          const pending = await tx.approvalTask.count({ where: currentNodeTasks });
          shouldAdvance = pending === 0;
          shouldReject = shouldAdvance;
        }
      } else if (activeNode.mode === "ALL") {
        if (decision === "REJECT") {
          await tx.approvalTask.updateMany({ where: currentNodeTasks, data: { status: "CANCELLED" } });
          shouldReject = true;
        } else {
          const pending = await tx.approvalTask.count({ where: currentNodeTasks });
          shouldAdvance = pending === 0;
        }
      } else {
        shouldReject = decision === "REJECT";
      }

      if (!shouldAdvance) {
        await tx.auditLog.create({ data: { actorId, action: "WORKFLOW_REJECTION_PENDING", entityType: task.instance.businessType, entityId: task.instance.businessId, detail: { taskId, comment, mode: activeNode.mode, waitingForOtherApprovers: true } } });
        return { success: true, decision, waitingForOtherApprovers: true };
      }

      if (shouldReject) {
        await tx.approvalTask.updateMany({ where: { instanceId: task.instanceId, status: "PENDING" }, data: { status: "CANCELLED" } });
        await tx.workflowInstance.update({ where: { id: task.instanceId }, data: { status: "REJECTED", completedAt: new Date() } });
        await this.updateBusinessStatus(tx, task.instance.businessType, task.instance.businessId, "REJECTED", comment);
        if (task.instance.businessType === "LEAVE") await this.releaseLeaveAllocations(tx, task.instance.businessId);
      } else {
        const applicantId = await this.getApplicantId(tx, task.instance.businessType, task.instance.businessId);
        const employee = await tx.employee.findUnique({ where: { id: applicantId } });
        if (!employee) throw new NotFoundException("申请员工不存在");
        const activated = await this.activateNextNode(tx, task.instanceId, employee.organizationId, applicantId, task.instance.businessType, task.instance.businessId, nodes, task.nodeIndex + 1);
        if (!activated) {
          await tx.workflowInstance.update({ where: { id: task.instanceId }, data: { status: "APPROVED", completedAt: new Date() } });
          await this.updateBusinessStatus(tx, task.instance.businessType, task.instance.businessId, "APPROVED", comment);
          if (task.instance.businessType === "LEAVE") await this.consumeLeaveAllocations(tx, task.instance.businessId);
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
      return { success: true, assigneeId: targetEmployeeId };
    });
  }

  async withdraw(tx: Prisma.TransactionClient, type: BusinessType, businessId: string) {
    const found = await tx.workflowInstance.findFirst({ where: { businessType: type, businessId, status: "PENDING" } });
    if (!found) return false;
    await tx.$queryRawUnsafe('SELECT "id" FROM "WorkflowInstance" WHERE "id" = $1 FOR UPDATE', found.id);
    const instance = await tx.workflowInstance.findFirst({ where: { id: found.id, status: "PENDING" } });
    if (!instance) return false;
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
      const ccIds = [...new Set(node.ccEmployeeIds || [])].filter(id => !approverIds.includes(id));
      if (ccIds.length) {
        const validCc = await tx.employee.findMany({ where: { id: { in: ccIds }, organizationId: orgId, status: "ACTIVE" }, select: { id: true } });
        if (validCc.length) await tx.workflowCc.createMany({ data: validCc.map(item => ({ instanceId, employeeId: item.id })), skipDuplicates: true });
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

  private async consumeLeaveAllocations(tx: Prisma.TransactionClient, leaveId: string) {
    const allocations = await tx.compTimeAllocation.findMany({ where: { leaveId, status: "RESERVED" }, include: { lot: true } });
    for (const item of allocations) {
      await tx.compTimeLot.update({ where: { id: item.lotId }, data: { reservedMinutes: { decrement: item.minutes }, consumedMinutes: { increment: item.minutes } } });
      await tx.compTimeAllocation.update({ where: { id: item.id }, data: { status: "CONSUMED" } });
      await tx.compTimeLedger.create({ data: { employeeId: item.lot.employeeId, lotId: item.lotId, leaveId, type: "DEBIT", minutes: item.minutes, note: "调休审批通过，扣减加班额度" } });
    }
  }
}
