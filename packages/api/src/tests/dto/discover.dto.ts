import { IsBoolean, IsOptional, IsString } from "class-validator";

export class DiscoverDto {
  @IsString() projectId!: string;
  @IsOptional() @IsString() intent?: string;
  @IsOptional() @IsString() openapi?: string;
  @IsOptional() @IsBoolean() probe?: boolean;
}
