import { NumberField as Primitive } from "@base-ui/react/number-field"
import { Minus, Plus } from "lucide-react"
import { cn } from "cn"

const STEP =
  "flex h-full w-8 items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50"

function NumberField({
  className,
  "aria-label": ariaLabel,
  ...props
}: Primitive.Root.Props) {
  return (
    <Primitive.Root {...props}>
      <Primitive.Group
        className={cn(
          "flex h-9 items-center overflow-hidden rounded-lg border border-input bg-input/30 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          className
        )}
      >
        <Primitive.Decrement className={STEP}>
          <Minus className="size-3.5" />
        </Primitive.Decrement>
        <Primitive.Input
          aria-label={ariaLabel}
          className="h-full w-14 border-x border-input bg-transparent text-center text-sm tabular-nums outline-none"
        />
        <Primitive.Increment className={STEP}>
          <Plus className="size-3.5" />
        </Primitive.Increment>
      </Primitive.Group>
    </Primitive.Root>
  )
}

export { NumberField }
