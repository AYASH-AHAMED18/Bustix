import { cn } from '@/lib/utils';

export function SectionHeading({
  eyebrow,
  title,
  text,
  align = 'left',
  className,
}: {
  eyebrow?: string;
  title: string;
  text?: string;
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div className={cn(align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl', className)}>
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h2 className={cn('heading-section', eyebrow && 'mt-2.5')}>{title}</h2>
      {text ? <p className="mt-3 text-sm leading-relaxed text-ink/60 sm:mt-4 sm:text-[15px]">{text}</p> : null}
    </div>
  );
}
