import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { PrismaService } from "../prisma/prisma.service";
import { getJwtSecret } from "./jwt-secret";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(config)
    });
  }
  async validate(payload: { sub: string }) {
    const employee = await this.prisma.employee.findUnique({ where: { id: payload.sub } });
    if (!employee || employee.status !== "ACTIVE") throw new UnauthorizedException();
    return { id: employee.id, organizationId: employee.organizationId, departmentId: employee.departmentId };
  }
}
