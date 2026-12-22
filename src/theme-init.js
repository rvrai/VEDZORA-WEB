'use strict';
// Run before stylesheet paint to restore only the explicit local visual preference.
try {
 if (localStorage.getItem('vedzora:theme:v1') === 'day') document.documentElement.dataset.theme='day';
} catch { /* A disabled localStorage must not prevent page rendering. */ }
