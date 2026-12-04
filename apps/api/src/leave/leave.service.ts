import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AnnualLeaveLedgerType, BusinessType, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ApprovalEngineService } from "../workflow/approval-engine.service";
import { organizationLocalDateKey } from "../overtime/calendar";
import { calculateLeaveMinutes, DEFAULT_LEAVE_SCHEDULE } from "./calculation";

function validYear(value: number): boolean {
  return Number.isInteger(value) && value >= 2000 && value <= 2200;
}

@Injectable()
export class LeaveService {
  constructor(private prisma: PrismaService, private engine: ApprovalEngineService) {}

  async preview(employeeId: string, body: { startAt: string; endAt: string }) {
    const startAt = new Date(body.startAt), endAt = new Date(body.endAt);
    if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) throw new BadRequestException("请假时间范围无效");
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { organizationId: true } });
    if (!employee) throw new NotFoundException("员工不存在");
    const organization = await this.prisma.organization.findUnique({ where: { id: employee.organizationId }, select: { id: true, timeZone: true, leavePolicy: true } });
    if (!organization) throw new NotFoundException("所属组织不存在");
    const from = new Date(startAt.getTime() - 2 * 86400000), to = new Date(endAt.getTime() + 2 * 86400000);
    from.setUTCHours(0, 0, 0, 0); to.setUTCHours(0, 0, 0, 0);
    const calendarDays = await this.prisma.workCalendarDay.findMany({ where: { organizationId: organization.id, date: { gte: from, lte: to } }, select: { date: true, dayType: true } });
    const calendarOverrides = new Map(calendarDays.map(item => [item.date.toISOString().slice(0, 10), item.dayType]));
    try {
      return calculateLeaveMinutes({ startAt, endAt, timeZone: organization.timeZone, schedule: organization.leavePolicy || DEFAULT_LEAVE_SCHEDULE, calendarOverrides });
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "请假时长计算失败");
    }
  }

  async create(employeeId: string, body: { leaveType: "ANNUAL"|"SICK"|"PERSONAL"|"COMP_TIME"; startAt: string; endAt: string; reason: string }) {
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException("请假时间范围无效");
    }
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true, organizationId: true } });
    if (!employee) throw new NotFoundException("员工不存在");
    const organization = await this.prisma.organization.findUnique({
      where: { id: employee.organizationId },
      select: { id: true, timeZone: true, leavePolicy: true }
    });
    if (!organization) throw new NotFoundException("所属组织不存在");

    const schedule = organization.leavePolicy || DEFAULT_LEAVE_SCHEDULE;
    const calendarFrom = new Date(startAt.getTime() - 2 * 86400000);
    const calendarTo = new Date(endAt.getTime() + 2 * 86400000);
    calendarFrom.setUTCHours(0, 0, 0, 0);
    calendarTo.setUTCHours(0, 0, 0, 0);
    const calendarDays = await this.prisma.workCalendarDay.findMany({
      where: { organizationId: organization.id, date: { gte: calendarFrom, lte: calendarTo } },
      select: { date: true, dayType: true }
    });
    const calendarOverrides = new Map(calendarDays.map(item => [item.date.toISOString().slice(0, 10), item.dayType]));
    let calculation: ReturnType<typeof calculateLeaveMinutes>;
    try {
      calculation = calculateLeaveMinutes({ startAt, endAt, timeZone: organization.timeZone, schedule, calendarOverrides });
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "请假时长计算失败");
    }

    return this.prisma.$transaction(async tx => {
      // Serialize submissions by employee so concurrent overlapping requests cannot both pass the overlap query.
      await tx.$queryRawUnsafe('SELECT "id" FROM "Employee" WHERE "id" = $1 FOR UPDATE', employeeId);
      const overlap = await tx.leaveApplication.findFirst({
        where: { employeeId, status: { in: ["PENDING", "APPROVED"] }, startAt: { lt: endAt }, endAt: { gt: startAt } },
        select: { id: true }
      });
      if (overlap) throw new BadRequestException("该时间段已有待审批或已批准的请假申请");

      const calculationSnapshot = {
        version: 1,
        timeZone: organization.timeZone,
        schedule: {
          morningStartMinute: schedule.morningStartMinute,
          morningEndMinute: schedule.morningEndMinute,
          afternoonStartMinute: schedule.afternoonStartMinute,
          afternoonEndMinute: schedule.afternoonEndMinute
        },
        minutesByYear: calculation.minutesByYear,
        days: calculation.days
      };
      const leave = await tx.leaveApplication.create({
        data: {
          employeeId,
          leaveType: body.leaveType,
          startAt,
          endAt,
          requestedMinutes: calculation.requestedMinutes,
          calculation: calculationSnapshot as unknown as Prisma.InputJsonValue,
          reason: body.reason.trim()
        }
      });

      if (body.leaveType === "COMP_TIME") {
        await this.reserveCompTime(tx, employeeId, leave.id, calculation.requestedMinutes);
      } else if (body.leaveType === "ANNUAL") {
        await this.reserveAnnualLeave(tx, employeeId, leave.id, calculation.minutesByYear);
      }

      await this.engine.start(tx, organization.id, employeeId, BusinessType.LEAVE, leave.id);
      await tx.auditLog.create({
        data: {
          actorId: employeeId,
          action: "LEAVE_SUBMITTED",
          entityType: "LeaveApplication",
          entityId: leave.id,
          detail: { leaveType: body.leaveType, requestedMinutes: calculation.requestedMinutes, calculation: calculationSnapshot }
        }
      });
      return leave;
    });
  }

  listMine(employeeId: string) {
    return this.prisma.leaveApplication.findMany({
      where: { employeeId }, include: { allocations: true, annualLeaveLedger: true },
      orderBy: { createdAt: "desc" }, take: 100
    });
  }

  async listManaged(actorId: string, orgId: string) {
    const actor = await this.prisma.employee.findUnique({ where: { id: actorId }, include: { roles: { include: { role: true } } } });
    if (!actor) throw new ForbiddenException();
    const admin = actor.roles.some(x => ["ADMIN", "HR"].includes(x.role.name));
    const where = admin
      ? { employee: { is: { organizationId: orgId } } }
      : { employee: { is: { organizationId: orgId, OR: [
          { managerId: actorId },
          { department: { is: { managerEmployeeId: actorId } } }
        ] } } };
    return this.prisma.leaveApplication.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true, employeeNo: true, department: { select: { id: true, name: true } } } },
        allocations: true,
        annualLeaveLedger: true
      },
      orderBy: { createdAt: "desc" }, take: 500
    });
  }

  async balance(employeeId: string) {
    const [compTime, employee] = await Promise.all([
      this.prisma.compTimeLot.aggregate({
        where: { employeeId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        _sum: { totalMinutes: true, reservedMinutes: true, consumedMinutes: true }
      }),
      this.prisma.employee.findUnique({ where: { id: employeeId }, select: { organization: { select: { timeZone: true } } } })
    ]);
    const totalMinutes = compTime._sum.totalMinutes || 0;
    const reservedMinutes = compTime._sum.reservedMinutes || 0;
    const consumedMinutes = compTime._sum.consumedMinutes || 0;
    const year = Number(organizationLocalDateKey(new Date(), employee?.organization.timeZone || "Asia/Shanghai").slice(0, 4));
    const annual = await this.prisma.annualLeaveBalance.findUnique({ where: { employeeId_year: { employeeId, year } } });
    return {
      totalMinutes, reservedMinutes, consumedMinutes,
      availableMinutes: totalMinutes - reservedMinutes - consumedMinutes,
      annualLeave: {
        year,
        totalMinutes: annual?.totalMinutes || 0,
        reservedMinutes: annual?.reservedMinutes || 0,
        consumedMinutes: annual?.consumedMinutes || 0,
        availableMinutes: (annual?.totalMinutes || 0) - (annual?.reservedMinutes || 0) - (annual?.consumedMinutes || 0)
      }
    };
  }

  async annualBalance(employeeId: string, year?: number) {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { organization: { select: { timeZone: true } } } });
    if (!employee) throw new NotFoundException("员工不存在");
    const targetYear = year ?? Number(organizationLocalDateKey(new Date(), employee.organization.timeZone).slice(0, 4));
    if (!validYear(targetYear)) throw new BadRequestException("年份必须在 2000 至 2200 之间");
    const balance = await this.prisma.annualLeaveBalance.findUnique({ where: { employeeId_year: { employeeId, year: targetYear } } });
    return {
      year: targetYear,
      totalMinutes: balance?.totalMinutes || 0,
      reservedMinutes: balance?.reservedMinutes || 0,
      consumedMinutes: balance?.consumedMinutes || 0,
      availableMinutes: (balance?.totalMinutes || 0) - (balance?.reservedMinutes || 0) - (balance?.consumedMinutes || 0)
    };
  }

  async annualBalances(actorId: string, orgId: string, year?: number) {
    await this.assertHr(actorId, orgId);
    const organization = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { timeZone: true } });
    if (!organization) throw new NotFoundException("所属组织不存在");
    const targetYear = year ?? Number(organizationLocalDateKey(new Date(), organization.timeZone).slice(0, 4));
    if (!validYear(targetYear)) throw new BadRequestException("年份必须在 2000 至 2200 之间");
    const employees = await this.prisma.employee.findMany({
      where: { organizationId: orgId, status: "ACTIVE" },
      select: { id: true, name: true, employeeNo: true, department: { select: { name: true } } },
      orderBy: { employeeNo: "asc" }
    });
    if (!employees.length) return [];
    const balances = await this.prisma.annualLeaveBalance.findMany({ where: { employeeId: { in: employees.map(item => item.id) }, year: targetYear } });
    const byEmployee = new Map(balances.map(item => [item.employeeId, item]));
    return employees.map(employee => {
      const item = byEmployee.get(employee.id);
      const totalMinutes = item?.totalMinutes || 0;
      const reservedMinutes = item?.reservedMinutes || 0;
      const consumedMinutes = item?.consumedMinutes || 0;
      return { employee, year: targetYear, totalMinutes, reservedMinutes, consumedMinutes, availableMinutes: totalMinutes - reservedMinutes - consumedMinutes };
    });
  }

  async setAnnualBalance(actorId: string, orgId: string, employeeId: string, input: { year: number; totalMinutes: number; note?: string }) {
    await this.assertHr(actorId, orgId);
    if (!validYear(input.year)) throw new BadRequestException("年份必须在 2000 至 2200 之间");
    if (!Number.isInteger(input.totalMinutes) || input.totalMinutes < 0 || input.totalMinutes > 1000000) {
      throw new BadRequestException("年假额度必须是 0 至 1000000 的整数分钟");
    }
    const employee = await this.prisma.employee.findFirst({ where: { id: employeeId, organizationId: orgId }, select: { id: true } });
    if (!employee) throw new NotFoundException("员工不存在或不属于当前组织");
    return this.prisma.$transaction(async tx => {
      await tx.annualLeaveBalance.upsert({
        where: { employeeId_year: { employeeId, year: input.year } },
        create: { employeeId, year: input.year },
        update: {}
      });
      await tx.$queryRawUnsafe('SELECT "id" FROM "AnnualLeaveBalance" WHERE "employeeId"=$1 AND "year"=$2 FOR UPDATE', employeeId, input.year);
      const current = await tx.annualLeaveBalance.findUniqueOrThrow({ where: { employeeId_year: { employeeId, year: input.year } } });
      if (input.totalMinutes < current.reservedMinutes + current.consumedMinutes) {
        throw new BadRequestException("新额度不能低于已冻结与已使用分钟数");
      }
      const difference = input.totalMinutes - current.totalMinutes;
      const updated = await tx.annualLeaveBalance.update({ where: { id: current.id }, data: { totalMinutes: input.totalMinutes } });
      if (difference !== 0) {
        await tx.annualLeaveLedger.create({
          data: {
            employeeId, balanceId: current.id, type: AnnualLeaveLedgerType.ADJUST, minutes: difference,
            note: input.note?.trim() || "HR 调整年度年假额度"
          }
        });
      }
      await tx.auditLog.create({
        data: { actorId, action: "ANNUAL_LEAVE_BALANCE_ADJUSTED", entityType: "AnnualLeaveBalance", entityId: current.id,
          detail: { employeeId, year: input.year, beforeMinutes: current.totalMinutes, afterMinutes: input.totalMinutes, difference, note: input.note } }
      });
      return updated;
    });
  }

  ledger(employeeId: string) {
    return this.prisma.compTimeLedger.findMany({ where: { employeeId }, orderBy: { createdAt: "desc" }, take: 200 });
  }

  async managedLedger(actorId: string, orgId: string) {
    const actor = await this.prisma.employee.findUnique({ where: { id: actorId }, include: { roles: { include: { role: true } } } });
    if (!actor) throw new ForbiddenException();
    const admin = actor.roles.some(x => ["ADMIN", "HR"].includes(x.role.name));
    const people = await this.prisma.employee.findMany({
      where: admin ? { organizationId: orgId } : { organizationId: orgId, OR: [
        { managerId: actorId },
        { department: { is: { managerEmployeeId: actorId } } }
      ] },
      select: { id: true, name: true, employeeNo: true }
    });
    const ids = people.map(p => p.id);
    if (!ids.length) return [];
    const records = await this.prisma.compTimeLedger.findMany({ where: { employeeId: { in: ids } }, orderBy: { createdAt: "desc" }, take: 1000 });
    const byId = new Map(people.map(p => [p.id, p]));
    return records.map(record => ({ ...record, employee: byId.get(record.employeeId) }));
  }

  decide(id: string, actorId: string, decision: "APPROVE"|"REJECT", comment: string) {
    return this.engine.actForBusiness(BusinessType.LEAVE, id, undefined, actorId, decision, comment);
  }

  async withdraw(id: string, employeeId: string) {
    const leave = await this.prisma.leaveApplication.findUnique({ where: { id } });
    if (!leave || leave.employeeId !== employeeId) throw new NotFoundException("请假申请不存在");
    if (leave.status !== "PENDING") throw new BadRequestException("只有审批中的申请可以撤回");
    return this.prisma.$transaction(async tx => {
      await this.engine.withdraw(tx, BusinessType.LEAVE, id);
      const current = await tx.leaveApplication.findUnique({ where: { id } });
      if (!current || current.employeeId !== employeeId) throw new NotFoundException("请假申请不存在");
      if (current.status !== "PENDING") throw new BadRequestException("申请已被审批，不能撤回");
      await this.releaseAnnualLeave(tx, id);
      const allocations = await tx.compTimeAllocation.findMany({ where: { leaveId: id, status: "RESERVED" }, include: { lot: true } });
      for (const allocation of allocations) {
        await tx.compTimeLot.update({ where: { id: allocation.lotId }, data: { reservedMinutes: { decrement: allocation.minutes } } });
        await tx.compTimeAllocation.update({ where: { id: allocation.id }, data: { status: "RELEASED" } });
        await tx.compTimeLedger.create({ data: { employeeId, lotId: allocation.lotId, leaveId: id, type: "RELEASE", minutes: allocation.minutes, note: "员工撤回调休申请，释放冻结额度" } });
      }
      await tx.auditLog.create({ data: { actorId: employeeId, action: "LEAVE_WITHDRAWN", entityType: "LeaveApplication", entityId: id,
        detail: { releasedCompTimeAllocationCount: allocations.length } } });
      return tx.leaveApplication.update({ where: { id }, data: { status: "WITHDRAWN" } });
    });
  }

  private async reserveCompTime(tx: Prisma.TransactionClient, employeeId: string, leaveId: string, requestedMinutes: number) {
    const sql = 'SELECT "id","totalMinutes","reservedMinutes","consumedMinutes" FROM "CompTimeLot" WHERE "employeeId"=$1 AND ("expiresAt" IS NULL OR "expiresAt">NOW()) AND "totalMinutes">"reservedMinutes"+"consumedMinutes" ORDER BY "expiresAt" ASC NULLS LAST,"createdAt" ASC FOR UPDATE';
    const lots = await tx.$queryRawUnsafe<Array<{ id: string; totalMinutes: number; reservedMinutes: number; consumedMinutes: number }>>(sql, employeeId);
    let remaining = requestedMinutes;
    for (const lot of lots) {
      const free = lot.totalMinutes - lot.reservedMinutes - lot.consumedMinutes;
      const take = Math.min(free, remaining);
      if (take <= 0) continue;
      await tx.compTimeLot.update({ where: { id: lot.id }, data: { reservedMinutes: { increment: take } } });
      await tx.compTimeAllocation.create({ data: { leaveId, lotId: lot.id, minutes: take } });
      await tx.compTimeLedger.create({ data: { employeeId, lotId: lot.id, leaveId, type: "RESERVE", minutes: take, note: "调休申请冻结额度" } });
      remaining -= take;
      if (remaining === 0) break;
    }
    if (remaining > 0) throw new BadRequestException("加班调休额度不足，可用额度不足");
  }

  private async reserveAnnualLeave(tx: Prisma.TransactionClient, employeeId: string, leaveId: string, minutesByYear: Record<string, number>) {
    for (const [yearKey, minutes] of Object.entries(minutesByYear)) {
      if (minutes <= 0) continue;
      const year = Number(yearKey);
      await tx.annualLeaveBalance.upsert({
        where: { employeeId_year: { employeeId, year } },
        create: { employeeId, year },
        update: {}
      });
      await tx.$queryRawUnsafe('SELECT "id" FROM "AnnualLeaveBalance" WHERE "employeeId"=$1 AND "year"=$2 FOR UPDATE', employeeId, year);
      const balance = await tx.annualLeaveBalance.findUniqueOrThrow({ where: { employeeId_year: { employeeId, year } } });
      const available = balance.totalMinutes - balance.reservedMinutes - balance.consumedMinutes;
      if (available < minutes) throw new BadRequestException(year + " 年年假额度不足，剩余 " + available + " 分钟，本次需要 " + minutes + " 分钟");
      await tx.annualLeaveBalance.update({ where: { id: balance.id }, data: { reservedMinutes: { increment: minutes } } });
      await tx.annualLeaveLedger.create({
        data: { employeeId, balanceId: balance.id, leaveId, type: AnnualLeaveLedgerType.RESERVE, minutes, note: "年假申请冻结额度" }
      });
    }
  }

  private async releaseAnnualLeave(tx: Prisma.TransactionClient, leaveId: string) {
    const reservations = await tx.annualLeaveLedger.findMany({ where: { leaveId, type: AnnualLeaveLedgerType.RESERVE }, include: { balance: true } });
    const completed = await tx.annualLeaveLedger.findMany({
      where: { leaveId, type: { in: [AnnualLeaveLedgerType.RELEASE, AnnualLeaveLedgerType.DEBIT] } },
      select: { balanceId: true }
    });
    const completedIds = new Set(completed.map(item => item.balanceId));
    for (const item of reservations) {
      if (completedIds.has(item.balanceId)) continue;
      await tx.annualLeaveBalance.update({ where: { id: item.balanceId }, data: { reservedMinutes: { decrement: item.minutes } } });
      await tx.annualLeaveLedger.create({
        data: { employeeId: item.employeeId, balanceId: item.balanceId, leaveId, type: AnnualLeaveLedgerType.RELEASE, minutes: item.minutes, note: "请假驳回或撤回，释放年假冻结额度" }
      });
    }
  }

  private async assertHr(actorId: string, orgId: string) {
    const actor = await this.prisma.employee.findFirst({ where: { id: actorId, organizationId: orgId }, include: { roles: { include: { role: true } } } });
    if (!actor?.roles.some(item => ["HR", "ADMIN"].includes(item.role.name))) throw new ForbiddenException("需要当前组织的 HR 或系统管理员权限");
  }
}
