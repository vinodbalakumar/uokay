export type DateOfBirthFieldProps = {
  value: string;
  onChange: (dateOnly: string) => void;
  maximumDate: Date;
  error?: string | null;
  disabled?: boolean;
};
