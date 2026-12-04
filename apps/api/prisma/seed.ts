import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
const prisma=new PrismaClient();
async function main() {
  const org=await prisma.organization.upsert({where:{id:"demo-org"},update:{},create:{id:"demo-org",name:"示例组织"}});
  const dept=await prisma.department.upsert({where:{id:"demo-dept"},update:{},create:{id:"demo-dept",organizationId:org.id,name:"管理部"}});
  const role=await prisma.role.upsert({where:{name:"ADMIN"},update:{},create:{name:"ADMIN",description:"系统管理员"}});
  const email=process.env.SEED_ADMIN_EMAIL||"admin@example.com",password=process.env.SEED_ADMIN_PASSWORD||"ChangeMe!123";
  const employee=await prisma.employee.upsert({where:{email},update:{},create:{organizationId:org.id,departmentId:dept.id,employeeNo:"ADMIN001",name:"系统管理员",email,passwordHash:await bcrypt.hash(password,12)}});
  await prisma.employeeRole.upsert({where:{employeeId_roleId:{employeeId:employee.id,roleId:role.id}},update:{},create:{employeeId:employee.id,roleId:role.id}});
  console.log("Seeded local admin:",email);
}
main().finally(()=>prisma.$disconnect());
