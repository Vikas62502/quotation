type Listener = (visible: boolean, label?: string) => void

let visible = false
let label = "Loading"
const listeners = new Set<Listener>()

export function subscribeAppLoader(listener: Listener) {
  listeners.add(listener)
  listener(visible, label)
  return () => {
    listeners.delete(listener)
  }
}

export function showAppLoader(nextLabel = "Loading") {
  visible = true
  label = nextLabel
  listeners.forEach((listener) => listener(true, label))
}

export function hideAppLoader() {
  visible = false
  listeners.forEach((listener) => listener(false, label))
}
