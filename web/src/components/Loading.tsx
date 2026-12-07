import type { CSSProperties, ReactElement } from 'react'

type Size = string | number

interface SkeletonProps {
  width?: Size
  height?: Size
  radius?: Size
  className?: string
}

export function Skeleton({ width = '100%', height = '1rem', radius = 6, className = '' }: SkeletonProps): ReactElement {
  const style: CSSProperties = { width, height, borderRadius: radius }
  return <span className={`skeleton ${className}`.trim()} style={style} aria-hidden="true" />
}

interface SkeletonTextProps {
  lines?: number
  className?: string
}

export function SkeletonText({ lines = 2, className = '' }: SkeletonTextProps): ReactElement {
  return (
    <span className={`skeleton-text ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? '62%' : '100%'} height="0.85rem" />
      ))}
    </span>
  )
}

interface SpinnerProps {
  size?: number
  label?: string
  className?: string
}

export function Spinner({ size = 16, label, className = '' }: SpinnerProps): ReactElement {
  return (
    <span className={`spinner-wrap ${className}`.trim()}>
      <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  )
}

export function LoadingBar({ label = '加载中' }: { label?: string }): ReactElement {
  return (
    <div className="loading-bar" role="progressbar" aria-label={label}>
      <span />
    </div>
  )
}

export function BootScreen(): ReactElement {
  return (
    <div className="boot-screen" role="status" aria-live="polite">
      <span className="brand boot-brand"><span className="brand-mark" aria-hidden="true">E</span>Englishly</span>
      <Spinner size={22} />
      <span className="muted small">正在加载登录状态…</span>
    </div>
  )
}

export function HomeSkeleton(): ReactElement {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载首页">
      <Skeleton width={230} height="1.7rem" className="skeleton-gap" />
      <div className="card">
        <div className="row spread">
          <div className="skeleton-stack">
            <Skeleton width={250} height="1.2rem" />
            <Skeleton width={185} height="0.85rem" />
          </div>
          <Skeleton width={96} height={46} radius={10} />
        </div>
      </div>
      <div className="grid skeleton-gap">
        {[0, 1, 2, 3].map((i) => (
          <div className="stat" key={i}>
            <Skeleton width="45%" height="1.6rem" className="skeleton-gap-sm" />
            <Skeleton width="70%" height="0.85rem" />
          </div>
        ))}
      </div>
      <div className="card">
        <Skeleton width={120} height="1.2rem" className="skeleton-gap-sm" />
        <div className="row" style={{ gap: '1.25rem', marginTop: '0.75rem' }}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} width={32} height={44} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function WordsSkeleton(): ReactElement {
  return (
    <div className="card" role="status" aria-live="polite" aria-label="正在加载单词">
      <Skeleton width={70} height="0.85rem" className="skeleton-gap" />
      <table>
        <thead>
          <tr>
            <th>单词</th>
            <th>释义</th>
            <th>级别</th>
            <th>状态</th>
            <th>下次复习</th>
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <tr key={i}>
              <td><Skeleton width="65%" height="0.95rem" /></td>
              <td><Skeleton width={i % 2 === 0 ? '80%' : '55%'} height="0.95rem" /></td>
              <td><Skeleton width={55} height="0.85rem" /></td>
              <td><Skeleton width={45} height="0.85rem" /></td>
              <td><Skeleton width={70} height="0.85rem" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function StatsSkeleton(): ReactElement {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载统计">
      <Skeleton width={90} height="1.7rem" className="skeleton-gap" />
      <div className="grid skeleton-gap">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div className="stat" key={i}>
            <Skeleton width="50%" height="1.6rem" className="skeleton-gap-sm" />
            <Skeleton width="75%" height="0.85rem" />
          </div>
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div className="card" key={i}>
          <Skeleton width={210} height="1.2rem" className="skeleton-gap-sm" />
          <Skeleton height={i === 0 ? 120 : 180} radius={8} />
        </div>
      ))}
    </div>
  )
}

export function StudySkeleton(): ReactElement {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载今日单词">
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <Skeleton width={64} height="0.85rem" />
        <Skeleton width={80} height="0.85rem" />
      </div>
      <Skeleton height={8} radius={99} />
      <div className="card question" style={{ marginTop: '1rem' }}>
        <div className="skeleton-center">
          <Skeleton width={200} height="2.2rem" className="skeleton-gap-sm" />
          <Skeleton width={140} height="0.9rem" />
        </div>
        <div className="options">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={48} radius={10} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function WordDetailSkeleton(): ReactElement {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载单词详情">
      <Skeleton width={70} height="0.9rem" className="skeleton-gap" />
      <div className="card">
        <Skeleton width={180} height="1.8rem" className="skeleton-gap-sm" />
        <Skeleton width={220} height="0.9rem" className="skeleton-gap-sm" />
        <SkeletonText lines={3} />
      </div>
      <div className="grid skeleton-gap">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div className="stat" key={i}>
            <Skeleton width="50%" height="1.4rem" className="skeleton-gap-sm" />
            <Skeleton width="70%" height="0.8rem" />
          </div>
        ))}
      </div>
      <div className="card">
        <Skeleton width={140} height="1.2rem" className="skeleton-gap-sm" />
        <SkeletonText lines={4} />
      </div>
    </div>
  )
}

export function ReviewSkeleton(): ReactElement {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载审核队列">
      <Skeleton width={120} height="1.7rem" className="skeleton-gap" />
      <Skeleton width={320} height="0.9rem" className="skeleton-gap" />
      <div className="row skeleton-gap" style={{ gap: '1.25rem' }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} width={90} height="0.9rem" />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div className="card" key={i}>
          <div className="row spread skeleton-gap-sm">
            <Skeleton width={150} height="1.1rem" />
            <Skeleton width={90} height="1.1rem" radius={99} />
          </div>
          <Skeleton width="45%" height="1rem" className="skeleton-gap-sm" />
          <Skeleton width="60%" height="0.85rem" className="skeleton-gap-sm" />
          <div className="row" style={{ gap: 6 }}>
            {[0, 1, 2, 3].map((j) => (
              <Skeleton key={j} width={84} height={30} radius={8} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function PlacementSkeleton(): ReactElement {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载测试单词">
      <Skeleton width={190} height="1.7rem" className="skeleton-gap" />
      <SkeletonText lines={2} className="skeleton-gap" />
      <div className="placement-list">
        {Array.from({ length: 12 }, (_, i) => (
          <div className="placement-skeleton" key={i}>
            <Skeleton width={16} height={16} radius={4} />
            <div className="skeleton-stack">
              <Skeleton width="55%" height="0.95rem" />
              <Skeleton width="80%" height="0.8rem" />
            </div>
          </div>
        ))}
      </div>
      <Skeleton width={150} height={44} radius={10} className="skeleton-gap" />
    </div>
  )
}
