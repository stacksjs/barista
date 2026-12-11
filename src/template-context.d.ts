/** Values supplied by the app and artwork server render contexts. */
declare const version: string
declare const appStore: boolean
declare const initialState: string
declare const durations: import('./durations').Duration[]
declare const batteryThresholds: readonly number[]

declare const storeArtwork: { title: string, emphasis: string, description: string, icon: string, capture: string, alternative: string }
