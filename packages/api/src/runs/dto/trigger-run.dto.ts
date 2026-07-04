import { IsOptional, IsString } from "class-validator";

export class TriggerRunDto {
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
