import { useState } from 'react'
import { Star } from 'lucide-react'

interface StarRatingProps {
  value: number
  interactive?: boolean
  onSelect?: (score: number) => void
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
}

const SCORE_LABELS = ['', '偏弱', '一般', '实用', '强势', '版本T0']

export function StarRating({
  value,
  interactive = false,
  onSelect,
  disabled = false,
  size = 'md',
}: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null)
  const activeScore = interactive && hovered !== null ? hovered : value

  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5'

  if (!interactive) {
    return (
      <div className="inline-flex items-center gap-0.5" aria-label={`评分 ${value.toFixed(1)} 星`}>
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = value >= star - 0.25
          return (
            <Star
              key={star}
              className={`${iconSize} ${
                filled ? 'fill-amber-400 text-amber-400' : 'fill-slate-100 text-slate-300'
              }`}
            />
          )
        })}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      <div
        className="inline-flex items-center gap-0.5"
        role="radiogroup"
        aria-label="给角色强度打星"
        onMouseLeave={() => setHovered(null)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = activeScore >= star
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`打 ${star} 星（${SCORE_LABELS[star]}）`}
              disabled={disabled}
              onMouseEnter={() => setHovered(star)}
              onFocus={() => setHovered(star)}
              onBlur={() => setHovered(null)}
              onClick={() => onSelect?.(star)}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl transition-transform hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <Star
                className={`${iconSize} transition-colors ${
                  filled ? 'fill-amber-400 text-amber-400' : 'fill-slate-100 text-slate-300 hover:text-amber-300'
                }`}
              />
            </button>
          )
        })}
      </div>
      {activeScore > 0 && (
        <span className="ml-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-700">
          {Math.round(activeScore)} 星 · {SCORE_LABELS[Math.round(activeScore)]}
        </span>
      )}
    </div>
  )
}
