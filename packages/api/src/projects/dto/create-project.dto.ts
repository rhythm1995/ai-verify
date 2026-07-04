import { IsBoolean, IsOptional, IsString } from "class-validator";

export class CreateProjectDto {
  @IsString() teamId!: string;
  @IsString() name!: string;
  @IsString() baseUrl!: string;

  /** Natural-language auth description (Auth Agent derives the injection rule). */
  @IsOptional()
  @IsString()
  authDescription?: string;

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
