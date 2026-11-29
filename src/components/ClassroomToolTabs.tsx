export default function ClassroomToolTabs<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: NoInfer<T>; label: string }>;
  onChange: (value: NoInfer<T>) => void;
}) {
  return <nav className="qs-record-tabs" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" className="qs-record-tab"
      aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
      {option.label}
    </button>)}
  </nav>;
}
