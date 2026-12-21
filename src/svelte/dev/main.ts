import '../../style.css';
import { mount } from 'svelte';
import { DeviceDetection } from '../../utils/deviceDetection';
import DesignSystem from './DesignSystem.svelte';

DeviceDetection.initialize();

mount(DesignSystem, { target: document.getElementById('app')! });
