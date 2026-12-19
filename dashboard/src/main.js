import { createApp } from 'vue'
import '@fortawesome/fontawesome-free/css/all.min.css'
import App from './App.vue'
import router from './router'
import { initTheme } from './utils/theme'
import { initCrossTabSync } from './utils/tabSync'
import { initLocale } from './i18n'

initTheme()
initLocale()
initCrossTabSync(router)

const app = createApp(App)
app.use(router)
app.mount('#app')
