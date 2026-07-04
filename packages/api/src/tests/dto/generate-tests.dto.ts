import { IsOptional, IsString } from "class-validator";

export class GenerateTestsDto {
  @IsString() projectId!: string;
  @IsString() intent!: string;
  @IsOptional() @IsString() endpoint?: string;
  @IsOptional() @IsString() type?: string; // "backend" | "frontend"
}
