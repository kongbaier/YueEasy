import { Radio } from '@base-ui/react/radio';
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group';

import { cn } from '@/shared/utils/cn';

function Root<T>({ className, ...props }: RadioGroupPrimitive.Props<T>) {
  return (
    <RadioGroupPrimitive
      className={cn('flex items-center gap-4', className)}
      {...props}
    />
  );
}

function Item({ className, children, ...props }: Radio.Root.Props) {
  return (
    <Radio.Root
      className={cn(
        'group/radio inline-flex cursor-pointer items-center gap-2 rounded-sm text-sm text-foreground outline-none select-none transition-colors duration-83 ease-out',
        'focus-visible:ring-2 focus-visible:ring-ring/20',
        'data-disabled:pointer-events-none data-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          'relative flex size-4 shrink-0 items-center justify-center rounded-full border border-border bg-card transition-colors duration-83 ease-out',
          'group-hover/radio:border-primary/60',
          'group-data-checked/radio:border-primary',
        )}
      >
        <Radio.Indicator className="size-2 rounded-full bg-primary" />
      </span>
      {children}
    </Radio.Root>
  );
}

export const RadioGroup = {
  Root,
  Item,
};
