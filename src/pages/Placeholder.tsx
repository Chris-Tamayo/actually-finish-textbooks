import { Card } from '../components/ui'
import { href } from '../router'

export function Placeholder({ title, task }: { title: string; task: string }) {
  return (
    <div className="page">
      <h1>{title}</h1>
      <Card>
        <p className="muted">
          Not built yet. This screen is task <strong>{task}</strong> in <code>docs/TASKS.md</code>.
        </p>
      </Card>
    </div>
  )
}

export function NotFound() {
  return (
    <div className="page">
      <h1>Not found</h1>
      <p>
        <a href={href()}>Go to Today</a>
      </p>
    </div>
  )
}
