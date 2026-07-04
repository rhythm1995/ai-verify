import { IsString } from "class-validator";

export class BatchRunDto {
  @IsString() projectId!: string;
}
