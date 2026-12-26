import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, UseGuards } from "@nestjs/common";
import { IsBoolean, IsIn, IsUUID } from "class-validator";
import { AdminAuthGuard, type AdminClaims } from "./admin-auth.guard.js";
import { CurrentAdmin } from "./admin-current.decorator.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { CallListenAuditService } from "./call-listen-audit.service.js";
import { CALL_LISTEN_AUDIT_NOTICE_VERSION } from "./call-listen-audit-policy.js";
import { data } from "./http.js";

class RequestListenAuditDto { @IsUUID() reportId!: string; }
class DecideListenAuditDto {
  @IsBoolean() accepted!: boolean;
  @IsIn([CALL_LISTEN_AUDIT_NOTICE_VERSION]) noticeVersion!: string;
  @IsBoolean() indicatorAcknowledged!: boolean;
}
@Controller("admin/calls")
@UseGuards(AdminAuthGuard)
export class AdminCallListenAuditController {
  constructor(private readonly service:CallListenAuditService){}
  @Get("listen-audit/readiness")
  @Header("Cache-Control","no-store")
  readiness(@CurrentAdmin() admin:AdminClaims) {
    return data(this.service.adminReadiness(admin));
  }
  @Post(":id/listen-audit")
  @Header("Cache-Control","no-store")
  async request(@CurrentAdmin() admin:AdminClaims,@Param("id",ParseUUIDPipe) id:string,@Body() body:RequestListenAuditDto) {
    return data(await this.service.request(admin,id,body.reportId));
  }
  @Get(":id/listen-audit/:requestId")
  @Header("Cache-Control","no-store")
  async status(@CurrentAdmin() admin:AdminClaims,@Param("id",ParseUUIDPipe) id:string,@Param("requestId",ParseUUIDPipe) requestId:string) {
    return data(await this.service.adminStatus(admin,id,requestId));
  }
}
@Controller("calls")
@UseGuards(UserAuthGuard)
export class ParticipantCallListenAuditController {
  constructor(private readonly service:CallListenAuditService){}
  @Get(":id/listen-audit")
  @Header("Cache-Control","no-store")
  async status(@CurrentUser() user:UserClaims,@Param("id",ParseUUIDPipe) id:string) {
    return data(await this.service.participantStatus(user,id));
  }
  @Put(":id/listen-audit/:requestId/decision")
  @Header("Cache-Control","no-store")
  async decide(@CurrentUser() user:UserClaims,@Param("id",ParseUUIDPipe) id:string,@Param("requestId",ParseUUIDPipe) requestId:string,@Body() body:DecideListenAuditDto) {
    return data(await this.service.decide(user,id,requestId,body));
  }
  @Delete(":id/listen-audit/:requestId")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control","no-store")
  async revoke(@CurrentUser() user:UserClaims,@Param("id",ParseUUIDPipe) id:string,@Param("requestId",ParseUUIDPipe) requestId:string) {
    return data(await this.service.revoke(user,id,requestId));
  }
}
