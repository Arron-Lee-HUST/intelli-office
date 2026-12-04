import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
@Injectable()
export class AuthService {
  constructor(private prisma:PrismaService,private jwt:JwtService) {}
  async login(email:string,password:string) {
    const employee=await this.prisma.employee.findUnique({where:{email},include:{department:true,roles:{include:{role:true}}}});
    if(!employee || employee.status!=="ACTIVE" || !(await bcrypt.compare(password,employee.passwordHash))) throw new UnauthorizedException("邮箱或密码错误");
    return {accessToken:await this.jwt.signAsync({sub:employee.id}),tokenType:"Bearer",expiresIn:28800,user:{id:employee.id,name:employee.name,email:employee.email,employeeNo:employee.employeeNo,department:employee.department.name,roles:employee.roles.map(x=>x.role.name)}};
  }
}
