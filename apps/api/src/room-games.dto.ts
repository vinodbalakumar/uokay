import { IsInt, Max, Min } from "class-validator";

export class SubmitTriviaAnswerDto {
  @IsInt() @Min(0) @Max(3)
  optionIndex!: number;
}
