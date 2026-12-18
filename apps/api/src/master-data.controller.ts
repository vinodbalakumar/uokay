import { Controller, Get } from "@nestjs/common";
import { data } from "./http.js";
import { MasterDataService } from "./master-data.service.js";

@Controller("master-data")
export class MasterDataController {
  constructor(private readonly masterData: MasterDataService) {}

  @Get("languages")
  async languages() { return data(await this.masterData.languages()); }

  @Get("interests")
  async interests() { return data(await this.masterData.interests()); }

  @Get("avatars")
  async avatars() { return data(await this.masterData.avatars()); }
}
