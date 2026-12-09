import React from 'react'
import ReactDOM from 'react-dom/client'
import App, { BriefPage, SigPadPage } from './App.jsx'
import DrRefPage from './DrRef.jsx'
import CremPage from './Crem.jsx'
const qs = new URLSearchParams(window.location.search)
const drrefToken = qs.get('drref')
const cremToken = qs.get('crem')
const briefParam = qs.get('brief')
const sigPad = qs.has('sigpad')
const legalDoc = qs.get('legal')
import { LegalPage } from './legal.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  drrefToken ? <DrRefPage token={drrefToken} /> : cremToken ? <CremPage token={cremToken} /> : briefParam ? <BriefPage param={briefParam} /> : sigPad ? <SigPadPage /> : legalDoc ? <LegalPage doc={legalDoc} /> : <App />
)
