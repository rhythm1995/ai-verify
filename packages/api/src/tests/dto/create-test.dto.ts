import { IsArray, IsOptional, IsString } from "class-validator";

export class CreateTestDto {
  @IsString() projectId!: string;
  @IsString() name!: string;
  @IsString() code!: string;

  @IsOptional()
  @IsString()
  type?: string; // "backend" | "frontend"

  @IsOptional() @IsString() codeVersion?: string;
  @IsOptional() @IsString() endpoint?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) produces?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) needs?: string[];
  @IsOptional() @IsString() setup?: string;
}
