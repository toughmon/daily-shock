import { mount } from 'svelte'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles/tokens.css'
import ShockApp from './ShockApp.svelte'

mount(ShockApp, { target: document.getElementById('app')! })
