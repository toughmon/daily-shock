import { mount } from 'svelte'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles/tokens.css'
import './styles/base.css'
import App from './App.svelte'

// 브라우저에서 `npm run dev`로 열면 샘플 데이터로 동작 (프로덕션 빌드에선 제거됨)
if (import.meta.env.DEV && !('__TAURI_INTERNALS__' in window)) {
  await import('./dev/mock')
}

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
