import { mount } from 'svelte'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '../styles/tokens.css'
import ShockPreview from './ShockPreview.svelte'

mount(ShockPreview, { target: document.getElementById('app')! })
