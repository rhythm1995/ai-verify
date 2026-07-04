import { IsBoolean, IsOptional, IsString } from "class-validator";

export class CreateProjectDto {
  @IsString() teamId!: string;
  @IsString() name!: string;
  @IsString() baseUrl!: string;

  /** Natural-language auth description (Auth Agent derives the injection rule). */
  @IsOptional()
  @IsString()
  authDescription?: string;

  /** P1: HS256 self-sign secret shared with the service under test (SPEC §6.6). */
  @IsOptional()
  @IsString()
  authSecret?: string;

  @IsOptional()
  @IsString()
  openapiUrl?: string;

  @IsOptional()
  @IsString()
  codeRepo?: string;

  @IsOptional()
  @IsBoolean()
  probeEnabled?: boolean;
}
