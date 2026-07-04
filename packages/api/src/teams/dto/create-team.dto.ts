import { IsArray, IsOptional, IsString } from "class-validator";

export class CreateTeamDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  members?: string[];
}
