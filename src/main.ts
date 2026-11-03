import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

// Follow the system's light or dark setting while the app is open.
const dark = matchMedia('(prefers-color-scheme: dark)')
const theme = () => (document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light')
dark.addEventListener('change', theme)
theme()

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
