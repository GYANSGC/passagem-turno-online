import { useState, useEffect, useRef } from "react";

const STORAGE_KEY = "hotel_turno_v3";

const TURNOS = [
  { id: "manha",   label: "Manhã",   emoji: "☀️",  horario: "07:00–15:00", cor: "#D97706", bg: "#FFFBEB", badge: "#FEF3C7", badgeText: "#92400E", gradFrom: "#FCD34D", gradTo: "#F59E0B" },
  { id: "tarde",   label: "Tarde",   emoji: "🌤",  horario: "15:00–23:00", cor: "#EA580C", bg: "#FFF7ED", badge: "#FFEDD5", badgeText: "#7C2D12", gradFrom: "#FB923C", gradTo: "#EA580C" },
  { id: "noturno", label: "Noturno", emoji: "🌙",  horario: "23:00–07:00", cor: "#1D4ED8", bg: "#EFF6FF", badge: "#DBEAFE", badgeText: "#1E3A5F", gradFrom: "#3B82F6", gradTo: "#1D4ED8" },
];

const SECOES = {
  manha:   ["identificacao","ocupacao","departures","vips","wakeup","encomendas","ocorrencias","manutencao","cafe_madrugador","mensagens"],
  tarde:   ["identificacao","ocupacao","latecheckout","vips","eventos","wakeup","encomendas","ocorrencias","manutencao","mensagens"],
  noturno: ["identificacao","ocupacao","noshow","vips","wakeup","encomendas","ocorrencias","manutencao","cafe_madrugador","mensagens"],
};

const SECAO_META = {
  identificacao:  { label: "Identificação",               icon: "🪪" },
  ocupacao:       { label: "Ocupação",                    icon: "🏨" },
  departures:     { label: "Departures",                  icon: "🔑" },
  latecheckout:   { label: "Late Check-out ou Renovação", icon: "⏰" },
  vips:           { label: "VIPs",                        icon: "⭐" },
  eventos:        { label: "Eventos & Grupos",            icon: "🎪" },
  encomendas:     { label: "Encomendas Recebidas",        icon: "📦" },
  ocorrencias:    { label: "Ocorrências",                 icon: "📋" },
  manutencao:     { label: "Manutenção",                  icon: "🔧" },
  cafe_madrugador:{ label: "Café da Manhã Madrugador",    icon: "☕" },
  mensagens:      { label: "Mensagens",                   icon: "💬" },
  wakeup:         { label: "Wake-up Calls",               icon: "⏰" },
  noshow:         { label: "No-shows",                    icon: "🚫" },
};

function todayStr() { return new Date().toISOString().slice(0, 10); }
function nowTime()  { return new Date().toTimeString().slice(0, 5); }
function fmtDate(d) { if (!d) return "—"; const [y,m,dia] = d.split("-"); return `${dia}/${m}/${y}`; }
function genId()    { return Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

// ─── SUPABASE ─────────────────────────────────────────────────────────────────
const SB_URL  = "https://pzkwaeelbpgtauhvfllm.supabase.co";
const SB_KEY  = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB6a3dhZWVsYnBndGF1aHZmbGxtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2ODAzNDYsImV4cCI6MjA5NzI1NjM0Nn0.ZfbJ6Nnb-E4cxSs4_D2ImRoWYnUiZMXp4VBY3h3MmVo";
const SB_HDR  = { "Content-Type":"application/json", "apikey": SB_KEY, "Authorization": `Bearer ${SB_KEY}`, "Prefer": "return=minimal" };

function liveId(tid) { return `live_${tid}_${todayStr()}`; }

async function sbUpsertForm(tid, formData) {
  try {
    const body = { id: liveId(tid), turno_id: tid, data: todayStr(), form_data: formData, saved_at: new Date().toISOString() };
    await fetch(`${SB_URL}/rest/v1/turnos`, { method:"POST", headers:{...SB_HDR,"Prefer":"resolution=merge-duplicates,return=minimal"}, body: JSON.stringify(body) });
  } catch(e) { console.warn("sbUpsertForm", e); }
}

async function sbLoadForms() {
  try {
    const ids = TURNOS.map(t => liveId(t.id)).map(i => `"${i}"`).join(",");
    const res = await fetch(`${SB_URL}/rest/v1/turnos?id=in.(${ids})&select=turno_id,form_data`, { headers: SB_HDR });
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    const out = {};
    rows.forEach(r => { out[r.turno_id] = r.form_data; });
    return out;
  } catch(e) { console.warn("sbLoadForms", e); return null; }
}

async function sbSaveHistory(entry) {
  try {
    const body = { id: entry.id, turno_id: entry.turnoId, data: entry.data?.data || todayStr(), form_data: entry.data, saved_at: entry.savedAt };
    await fetch(`${SB_URL}/rest/v1/turnos`, { method:"POST", headers:{...SB_HDR,"Prefer":"resolution=merge-duplicates,return=minimal"}, body: JSON.stringify(body) });
  } catch(e) { console.warn("sbSaveHistory", e); }
}

async function sbLoadHistory() {
  try {
    const res = await fetch(`${SB_URL}/rest/v1/turnos?order=saved_at.desc&limit=50&select=id,turno_id,data,saved_at,form_data`, { headers: SB_HDR });
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.filter(r => !r.id.startsWith("live_")).map(r => ({ id: r.id, turnoId: r.turno_id, savedAt: r.saved_at, data: r.form_data }));
  } catch(e) { console.warn("sbLoadHistory", e); return []; }
}

async function sbDeleteEntry(id) {
  try { await fetch(`${SB_URL}/rest/v1/turnos?id=eq.${id}`, { method:"DELETE", headers: SB_HDR }); } catch(e) { console.warn("sbDeleteEntry", e); }
}

function loadLocal() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; } }
function saveLocal(d) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch {} }

const labelStyle = { fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#6B7280", textTransform: "uppercase", fontFamily: "'Plus Jakarta Sans',sans-serif", display: "block", marginBottom: 5 };
const inputBase  = { border: "1.5px solid #E5E7EB", borderRadius: 8, padding: "9px 12px", fontSize: 14, fontFamily: "'Plus Jakarta Sans',sans-serif", color: "#111827", background: "#F9FAFB", outline: "none", width: "100%", transition: "border-color .15s,box-shadow .15s,background .15s" };

function onFocus(e) { e.target.style.borderColor="#6366F1"; e.target.style.boxShadow="0 0 0 3px rgba(201,168,76,.15)"; e.target.style.background="#fff"; }
function onBlur(e)  { e.target.style.borderColor="#E5E7EB"; e.target.style.boxShadow="none"; e.target.style.background="#F9FAFB"; }

function Field({ label, children, flex="1 1 180px", minWidth=140 }) {
  return <div style={{ display:"flex", flexDirection:"column", flex, minWidth }}>{label && <label style={labelStyle}>{label}</label>}{children}</div>;
}
function Input({ label, value, onChange, placeholder="", type="text", flex, minWidth }) {
  return <Field label={label} flex={flex} minWidth={minWidth}><input type={type} value={value||""} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={inputBase} onFocus={onFocus} onBlur={onBlur}/></Field>;
}
function Textarea({ label, value, onChange, placeholder="", rows=3 }) {
  return <Field label={label} flex="1 1 100%"><textarea value={value||""} onChange={e=>onChange(e.target.value)} placeholder={placeholder} rows={rows} style={{...inputBase,resize:"vertical"}} onFocus={onFocus} onBlur={e=>{e.target.style.borderColor="#E5E7EB";e.target.style.boxShadow="none";e.target.style.background="#F9FAFB";}}/></Field>;
}
function Sel({ label, value, onChange, options, flex, minWidth }) {
  return <Field label={label} flex={flex||"1 1 150px"} minWidth={minWidth||120}><select value={value||""} onChange={e=>onChange(e.target.value)} style={{...inputBase,cursor:"pointer",color:value?"#111827":"#9CA3AF"}} onFocus={onFocus} onBlur={onBlur}><option value="">Selecione…</option>{options.map(o=><option key={o.v||o} value={o.v||o}>{o.l||o}</option>)}</select></Field>;
}
function Toggle({ value, onChange, labelOn="Sim", labelOff="Não" }) {
  return (
    <button onClick={()=>onChange(!value)} style={{ display:"flex",alignItems:"center",gap:8,background:"none",border:"none",cursor:"pointer",padding:0 }}>
      <span style={{ width:40,height:22,borderRadius:11,background:value?"#22C55E":"#D1D5DB",position:"relative",display:"inline-block",transition:"background .2s",flexShrink:0 }}>
        <span style={{ position:"absolute",top:2,left:value?20:2,width:18,height:18,borderRadius:"50%",background:"#fff",transition:"left .2s",boxShadow:"0 1px 3px rgba(0,0,0,.25)" }}/>
      </span>
      <span style={{ fontSize:13,color:value?"#166534":"#6B7280",fontWeight:600,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{value?labelOn:labelOff}</span>
    </button>
  );
}
function Row({ children, mt=0 }) { return <div style={{ display:"flex",flexWrap:"wrap",gap:12,marginTop:mt,marginBottom:12 }}>{children}</div>; }

const STATUS_OPTS = [
  { v:"aberto",    l:"Aberto",        bg:"#FEE2E2", color:"#991B1B" },
  { v:"andamento", l:"Em andamento",  bg:"#FEF9C3", color:"#854D0E" },
  { v:"resolvido", l:"Resolvido",     bg:"#DCFCE7", color:"#166534" },
];
function StatusSel({ value, onChange }) {
  const cur = STATUS_OPTS.find(o=>o.v===value)||STATUS_OPTS[0];
  return <select value={value||"aberto"} onChange={e=>onChange(e.target.value)} style={{ border:"none",borderRadius:20,padding:"4px 10px",fontSize:12,fontWeight:700,background:cur.bg,color:cur.color,cursor:"pointer",fontFamily:"'Plus Jakarta Sans',sans-serif",outline:"none" }}>{STATUS_OPTS.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}</select>;
}

// ─── FILE UPLOAD COMPONENT ───────────────────────────────────────────────────
function FileUpload({ files=[], onChange }) {
  const inputRef = useRef(null);

  function handleFiles(e) {
    const newFiles = Array.from(e.target.files);
    const readers = newFiles.map(f => new Promise(res => {
      const reader = new FileReader();
      reader.onload = ev => res({ id: genId(), name: f.name, size: f.size, type: f.type, data: ev.target.result });
      reader.readAsDataURL(f);
    }));
    Promise.all(readers).then(loaded => onChange([...files, ...loaded]));
    e.target.value = "";
  }

  function removeFile(id) { onChange(files.filter(f => f.id !== id)); }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + " KB";
    return (bytes/(1024*1024)).toFixed(1) + " MB";
  }

  function getIcon(type) {
    if (type?.includes("pdf")) return "📄";
    if (type?.includes("image")) return "🖼";
    if (type?.includes("word") || type?.includes("document")) return "📝";
    if (type?.includes("sheet") || type?.includes("excel")) return "📊";
    return "📎";
  }

  return (
    <div>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor="#6366F1"; e.currentTarget.style.background="#EEF2FF"; }}
        onDragLeave={e => { e.currentTarget.style.borderColor="#D1D5DB"; e.currentTarget.style.background="#FAFAFA"; }}
        onDrop={e => { e.preventDefault(); e.currentTarget.style.borderColor="#D1D5DB"; e.currentTarget.style.background="#FAFAFA"; const dt = e.dataTransfer; if (dt.files.length) { const fake = { target: { files: dt.files, value: "" } }; handleFiles(fake); } }}
        style={{ border:"2px dashed #D1D5DB",borderRadius:10,padding:"20px 16px",textAlign:"center",cursor:"pointer",background:"#FAFAFA",transition:"all .2s" }}
      >
        <div style={{ fontSize:28,marginBottom:6 }}>📂</div>
        <div style={{ fontSize:13,color:"#6B7280",fontFamily:"'Plus Jakarta Sans',sans-serif",fontWeight:600 }}>Clique para enviar ou arraste arquivos aqui</div>
        <div style={{ fontSize:11,color:"#9CA3AF",marginTop:4,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>PDF, imagens, Word, Excel — qualquer formato</div>
      </div>
      <input ref={inputRef} type="file" multiple onChange={handleFiles} style={{ display:"none" }} />
      {files.length > 0 && (
        <div style={{ marginTop:12,display:"flex",flexDirection:"column",gap:8 }}>
          {files.map(f => (
            <div key={f.id} style={{ display:"flex",alignItems:"center",gap:10,background:"#F8FAFC",borderRadius:8,padding:"9px 12px",border:"1px solid #E5E7EB" }}>
              <span style={{ fontSize:20 }}>{getIcon(f.type)}</span>
              <div style={{ flex:1,minWidth:0 }}>
                <div style={{ fontSize:13,fontWeight:600,color:"#111827",fontFamily:"'Plus Jakarta Sans',sans-serif",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{f.name}</div>
                <div style={{ fontSize:11,color:"#9CA3AF" }}>{formatSize(f.size)}</div>
              </div>
              {f.type?.includes("image") && (
                <img src={f.data} alt={f.name} style={{ width:36,height:36,objectFit:"cover",borderRadius:6,border:"1px solid #E5E7EB" }}/>
              )}
              <a href={f.data} download={f.name} style={{ padding:"4px 10px",borderRadius:6,background:"#EFF6FF",color:"#1D4ED8",fontSize:11,fontWeight:700,textDecoration:"none",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>⬇</a>
              <button onClick={()=>removeFile(f.id)} style={{ background:"none",border:"none",cursor:"pointer",color:"#D1D5DB",fontSize:18,padding:"2px 4px",lineHeight:1 }} onMouseEnter={e=>e.target.style.color="#EF4444"} onMouseLeave={e=>e.target.style.color="#D1D5DB"}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── DYNAMIC TABLE ────────────────────────────────────────────────────────────
function DynTable({ cols, rows=[], onAdd, onChange, onRemove, addLabel="+ Adicionar linha" }) {
  return (
    <div style={{ overflowX:"auto" }}>
      <table style={{ width:"100%",borderCollapse:"collapse",fontSize:13,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>
        <thead>
          <tr>{cols.map(c=><th key={c.key} style={{ padding:"8px 10px",background:"#F3F4F6",color:"#374151",fontWeight:700,fontSize:11,textTransform:"uppercase",letterSpacing:".06em",textAlign:"left",borderBottom:"2px solid #E5E7EB",whiteSpace:"nowrap" }}>{c.label}</th>)}<th style={{ width:32,background:"#F3F4F6",borderBottom:"2px solid #E5E7EB" }}/></tr>
        </thead>
        <tbody>
          {rows.map((row,ri)=>(
            <tr key={ri} style={{ background:ri%2===0?"#FAFAFA":"#fff" }}>
              {cols.map(c=>(
                <td key={c.key} style={{ padding:"4px 5px",borderBottom:"1px solid #F3F4F6" }}>
                  {c.type==="select"
                    ? <select value={row[c.key]||""} onChange={e=>onChange(ri,c.key,e.target.value)} style={{ border:"1.5px solid #E5E7EB",borderRadius:7,padding:"6px 8px",fontSize:13,fontFamily:"'Plus Jakarta Sans',sans-serif",width:"100%",background:"#fff",outline:"none",color:row[c.key]?"#111827":"#9CA3AF" }}><option value="">—</option>{(c.options||[]).map(o=><option key={o.v||o} value={o.v||o}>{o.l||o}</option>)}</select>
                  : c.type==="status"
                    ? <StatusSel value={row[c.key]} onChange={v=>onChange(ri,c.key,v)}/>
                  : c.type==="toggle"
                    ? <div style={{ display:"flex",justifyContent:"center" }}><Toggle value={row[c.key]} onChange={v=>onChange(ri,c.key,v)}/></div>
                  : <input value={row[c.key]||""} onChange={e=>onChange(ri,c.key,e.target.value)} placeholder={c.ph||""} style={{ border:"1.5px solid #E5E7EB",borderRadius:7,padding:"6px 8px",fontSize:13,fontFamily:"'Plus Jakarta Sans',sans-serif",width:"100%",background:"transparent",color:"#111827",outline:"none",minWidth:c.minW||80 }} onFocus={e=>{e.target.style.borderColor="#6366F1";e.target.style.background="#fff";}} onBlur={e=>{e.target.style.borderColor="#E5E7EB";e.target.style.background="transparent";}}/>}
                </td>
              ))}
              <td style={{ textAlign:"center",borderBottom:"1px solid #F3F4F6",padding:"4px" }}>
                <button onClick={()=>onRemove(ri)} style={{ background:"none",border:"none",cursor:"pointer",color:"#D1D5DB",fontSize:18,lineHeight:1,padding:"2px 4px" }} onMouseEnter={e=>e.target.style.color="#EF4444"} onMouseLeave={e=>e.target.style.color="#D1D5DB"}>×</button>
              </td>
            </tr>
          ))}
          {rows.length===0&&<tr><td colSpan={cols.length+1} style={{ textAlign:"center",padding:20,color:"#9CA3AF",fontSize:13,fontStyle:"italic" }}>Nenhum registro ainda</td></tr>}
        </tbody>
      </table>
      <button onClick={onAdd} style={{ marginTop:10,padding:"7px 14px",border:"1.5px dashed #D1D5DB",borderRadius:8,background:"none",cursor:"pointer",fontSize:12,color:"#9CA3AF",fontFamily:"'Plus Jakarta Sans',sans-serif",fontWeight:600,transition:"all .15s" }} onMouseEnter={e=>{e.target.style.borderColor="#6366F1";e.target.style.color="#6366F1";}} onMouseLeave={e=>{e.target.style.borderColor="#D1D5DB";e.target.style.color="#9CA3AF";}}>{addLabel}</button>
    </div>
  );
}

// ─── SECTION CARD ─────────────────────────────────────────────────────────────
function SecCard({ id, title, icon, cor, children }) {
  const [open, setOpen] = useState(true);
  return (
    <div id={id} style={{ background:"#fff",borderRadius:14,border:"1px solid #E5E7EB",overflow:"hidden",marginBottom:14,boxShadow:"0 1px 6px rgba(0,0,0,.05)",scrollMarginTop:130 }}>
      <div onClick={()=>setOpen(o=>!o)} style={{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"13px 18px",background:"#FAFAFA",borderBottom:open?`2px solid ${cor}`:"1px solid #F3F4F6",cursor:"pointer",userSelect:"none" }}>
        <div style={{ display:"flex",alignItems:"center",gap:9 }}><span style={{ fontSize:17 }}>{icon}</span><span style={{ fontWeight:700,fontSize:13.5,color:"#111827",fontFamily:"'Plus Jakarta Sans',sans-serif",letterSpacing:".01em" }}>{title}</span></div>
        <span style={{ color:"#9CA3AF",fontSize:18,display:"inline-block",transform:open?"rotate(180deg)":"none",transition:"transform .2s" }}>⌄</span>
      </div>
      {open&&<div style={{ padding:"18px 18px 14px" }}>{children}</div>}
    </div>
  );
}

// ─── PROGRESS ─────────────────────────────────────────────────────────────────
function Progress({ formData, turnoId }) {
  const filled = Object.keys(formData).filter(k=>{ const v=formData[k]; if(Array.isArray(v))return v.length>0; if(typeof v==="boolean")return v; return v&&String(v).trim(); }).length;
  const total = Math.max(SECOES[turnoId].length*3,12);
  const pct = Math.min(100,Math.round((filled/total)*100));
  const color = pct<40?"#EF4444":pct<75?"#6366F1":"#22C55E";
  return <div style={{ display:"flex",alignItems:"center",gap:10 }}><div style={{ flex:1,height:7,background:"#E5E7EB",borderRadius:4,overflow:"hidden" }}><div style={{ width:`${pct}%`,height:"100%",background:color,borderRadius:4,transition:"width .4s" }}/></div><span style={{ fontSize:12,fontWeight:700,color,minWidth:38,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{pct}%</span></div>;
}

// ─── OCUPAÇÃO CARDS ───────────────────────────────────────────────────────────
function OcupCards({ data, set }) {
  const cards = [
    { k:"uh_ocupadas",    label:"UHs Ocupadas",    icon:"🛏" },
    { k:"uh_disponiveis", label:"Disponíveis",      icon:"✅" },
    { k:"checkins_prev",  label:"Check-ins Prev.",  icon:"🔑" },
    { k:"checkouts_prev", label:"Check-outs Prev.", icon:"🚪" },
    { k:"bloqueios",      label:"Bloqueios",        icon:"🚫" },
    { k:"pct_ocupacao",   label:"% Ocupação",       icon:"📊" },
    { k:"hospedes_total", label:"Total Hóspedes",   icon:"👥" },
    { k:"no_shows",       label:"No-shows",         icon:"❌" },
  ];
  return <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:10 }}>{cards.map(c=><div key={c.k} style={{ background:"#F9FAFB",borderRadius:10,padding:"11px 13px",border:"1.5px solid #E5E7EB" }}><div style={{ fontSize:11,color:"#6B7280",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:5,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{c.icon} {c.label}</div><input value={data[c.k]||""} onChange={e=>set(c.k,e.target.value)} placeholder="—" style={{ border:"none",background:"transparent",fontSize:22,fontWeight:800,color:"#111827",width:"100%",outline:"none",fontFamily:"'Plus Jakarta Sans',sans-serif" }}/></div>)}</div>;
}

// ─── ASSINATURAS ──────────────────────────────────────────────────────────────
function Assinaturas({ data, set, cor }) {
  return (
    <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:14 }}>
      {[{p:"enc",label:"Encerra o Turno"},{p:"ass",label:"Assume o Turno"}].map(({p,label})=>(
        <div key={p} style={{ background:"#F9FAFB",borderRadius:12,padding:16,border:`1.5px solid ${cor}40` }}>
          <div style={{ fontSize:11,fontWeight:700,textTransform:"uppercase",letterSpacing:".08em",color:cor,marginBottom:12,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{label}</div>
          <Row>
            <Input label="Nome completo" value={data[`${p}_nome`]} onChange={v=>set(`${p}_nome`,v)} flex="1 1 140px"/>
            <Input label="Hora" value={data[`${p}_hora`]} onChange={v=>set(`${p}_hora`,v)} type="time" flex="0 0 110px" minWidth={90}/>
          </Row>
          <div style={{ marginTop:8 }}>
            <label style={labelStyle}>Assinatura digital</label>
            <div onClick={()=>{ if(data[`${p}_nome`])set(`${p}_signed`,!data[`${p}_signed`]); }} style={{ border:`1.5px dashed ${data[`${p}_signed`]?"#22C55E":"#D1D5DB"}`,borderRadius:9,height:52,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",background:data[`${p}_signed`]?"#F0FDF4":"#fff",transition:"all .2s" }}>
              {data[`${p}_signed`]
                ?<span style={{ color:"#16A34A",fontWeight:700,fontSize:14,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>✓ Assinado — {data[`${p}_nome`]}</span>
                :<span style={{ color:"#9CA3AF",fontSize:13,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>{data[`${p}_nome`]?"Clique para assinar":"Preencha o nome primeiro"}</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── WAKE-UP CALLS (shared) ───────────────────────────────────────────────────
function WakeUpSection({ id, cor, tbl }) {
  return (
    <SecCard id={id} title="Wake-up Calls" icon="⏰" cor={cor}>
      <DynTable
        cols={[
          { key:"uh",       label:"UH",       ph:"201" },
          { key:"hospede",  label:"Hóspede",  ph:"Nome" },
          { key:"hora",     label:"Hora",     ph:"05:30" },
          { key:"metodo",   label:"Método",   type:"select", options:["Telefone","Sistema","Pessoalmente","App"] },
          { key:"executado",label:"Executado?",type:"toggle" },
          { key:"obs",      label:"Obs." },
        ]}
        rows={tbl.rows} onAdd={()=>tbl.add()} onChange={tbl.chg} onRemove={tbl.del}
        addLabel="+ Adicionar wake-up call"
      />
    </SecCard>
  );
}

// ─── TURNO FORM ───────────────────────────────────────────────────────────────
function TurnoForm({ turno, data, set }) {
  const { id, cor } = turno;

  function tbl(key) {
    const rows = data[key]||[];
    return {
      rows,
      add:(def={})=>set(key,[...rows,{_id:genId(),...def}]),
      chg:(i,col,val)=>{ const r=[...rows]; r[i]={...r[i],[col]:val}; set(key,r); },
      del:(i)=>set(key,rows.filter((_,ri)=>ri!==i)),
    };
  }

  const s = SECOES[id];

  return (
    <div>
      {/* IDENTIFICAÇÃO */}
      {s.includes("identificacao") && (
        <SecCard id={`sec-${id}-identificacao`} title="Identificação do Turno" icon="🪪" cor={cor}>
          <Row>
            <Input label="Data" value={data.data} onChange={v=>set("data",v)} type="date" flex="0 0 160px"/>
            <Input label="Plantonista que encerra" value={data.enc_plantonista} onChange={v=>set("enc_plantonista",v)} placeholder="Nome completo"/>
            <Input label="Plantonista que assume" value={data.ass_plantonista} onChange={v=>set("ass_plantonista",v)} placeholder="Nome completo"/>
          </Row>
          <Row>
            <Input label="Hora da passagem" value={data.hora_passagem} onChange={v=>set("hora_passagem",v)} type="time" flex="0 0 140px"/>
            <Input label="Supervisor de plantão" value={data.supervisor} onChange={v=>set("supervisor",v)} flex="1 1 160px"/>
            <Sel label="Status geral" value={data.status_geral} onChange={v=>set("status_geral",v)} options={["Tranquilo","Movimento normal","Agitado","Emergência"]}/>
            <Sel label="Clima c/ hóspedes" value={data.clima} onChange={v=>set("clima",v)} options={["Excelente","Bom","Neutro","Tenso","Crítico"]}/>
          </Row>
          <Row><Textarea label="Observações gerais da passagem" value={data.obs_geral} onChange={v=>set("obs_geral",v)} placeholder="Descreva o contexto geral…" rows={2}/></Row>
        </SecCard>
      )}

      {/* OCUPAÇÃO */}
      {s.includes("ocupacao") && (
        <SecCard id={`sec-${id}-ocupacao`} title="Situação da Ocupação" icon="🏨" cor={cor}>
          <OcupCards data={data} set={set}/>
          <Row mt={12}><Textarea label="Observações sobre ocupação" value={data.obs_ocupacao} onChange={v=>set("obs_ocupacao",v)} placeholder="Situações especiais, grupos, overbooking…" rows={2}/></Row>
        </SecCard>
      )}

      {/* DEPARTURES (só manhã) */}
      {s.includes("departures") && (
        <SecCard id={`sec-${id}-departures`} title="Departures" icon="🔑" cor={cor}>
          <DynTable
            cols={[
              { key:"uh",       label:"UH",         ph:"101",  minW:60 },
              { key:"hospede",  label:"Hóspede",    ph:"Nome", minW:130 },
              { key:"hora_prev",label:"Previsto",   ph:"12:00",minW:70 },
              { key:"hora_real",label:"Real",       ph:"12:30",minW:70 },
              { key:"status",   label:"Status",     type:"select", options:["Realizado","Pendente","No-show","Recusado"], minW:110 },
              { key:"cobranca", label:"Cobrança (R$)",ph:"0,00",minW:90 },
              { key:"pendencia",label:"Pendências", ph:"Objetos, débitos…", minW:160 },
            ]}
            rows={tbl("departures").rows} onAdd={()=>tbl("departures").add()} onChange={tbl("departures").chg} onRemove={tbl("departures").del}
          />
        </SecCard>
      )}

      {/* LATE CHECK-OUT OU RENOVAÇÃO (só tarde) */}
      {s.includes("latecheckout") && (
        <SecCard id={`sec-${id}-latecheckout`} title="Late Check-out ou Renovação" icon="⏰" cor={cor}>
          <DynTable
            cols={[
              { key:"uh",        label:"UH",          ph:"301" },
              { key:"hospede",   label:"Hóspede",     ph:"Nome" },
              { key:"tipo",      label:"Tipo",        type:"select", options:["Late Check-out","Renovação de Diária","Extensão"] },
              { key:"hora_orig", label:"Hora Orig.",  ph:"12:00" },
              { key:"hora_nova", label:"Novo Horário",ph:"15:00" },
              { key:"diarias",   label:"Diárias extras",ph:"0" },
              { key:"taxa",      label:"Taxa (R$)",   ph:"0,00" },
              { key:"autorizado",label:"Autorizado por",ph:"Supervisor" },
              { key:"status",    label:"Status",      type:"select", options:["Aprovado","Pendente","Recusado"] },
            ]}
            rows={tbl("latecheckout").rows} onAdd={()=>tbl("latecheckout").add()} onChange={tbl("latecheckout").chg} onRemove={tbl("latecheckout").del}
          />
        </SecCard>
      )}

      {/* VIPs */}
      {s.includes("vips") && (
        <SecCard id={`sec-${id}-vips`} title="Hóspedes VIP & Atenção Especial" icon="⭐" cor={cor}>
          <DynTable
            cols={[
              { key:"uh",         label:"UH",         ph:"501" },
              { key:"nome",       label:"Nome",       ph:"Hóspede" },
              { key:"nivel",      label:"Nível",      type:"select", options:["VIP 1","VIP 2","VIP 3","Fidelidade","Corporativo","Aniversariante"] },
              { key:"solicitacao",label:"Solicitação/Atenção",ph:"Flores, dieta, berço…",minW:180 },
              { key:"status",     label:"Status",     type:"status" },
            ]}
            rows={tbl("vips").rows} onAdd={()=>tbl("vips").add()} onChange={tbl("vips").chg} onRemove={tbl("vips").del}
          />
        </SecCard>
      )}

      {/* EVENTOS (só tarde) */}
      {s.includes("eventos") && (
        <SecCard id={`sec-${id}-eventos`} title="Eventos & Grupos" icon="🎪" cor={cor}>
          <DynTable
            cols={[
              { key:"grupo",      label:"Grupo/Evento",ph:"Nome" },
              { key:"local",      label:"Sala/Local",  ph:"Salão A" },
              { key:"inicio",     label:"Início",      ph:"18:00" },
              { key:"fim",        label:"Término",     ph:"22:00" },
              { key:"pax",        label:"Pax",         ph:"Qtd." },
              { key:"responsavel",label:"Responsável", ph:"Contato" },
              { key:"obs",        label:"Observações" },
            ]}
            rows={tbl("eventos").rows} onAdd={()=>tbl("eventos").add()} onChange={tbl("eventos").chg} onRemove={tbl("eventos").del}
          />
        </SecCard>
      )}

      {/* WAKE-UP CALLS (todos os turnos) */}
      {s.includes("wakeup") && <WakeUpSection id={`sec-${id}-wakeup`} cor={cor} tbl={tbl("wakeup_calls")} />}

      {/* OCORRÊNCIAS */}
      {s.includes("ocorrencias") && (
        <SecCard id={`sec-${id}-ocorrencias`} title="Ocorrências & Incidentes" icon="📋" cor={cor}>
          <DynTable
            cols={[
              { key:"hora",       label:"Hora",       ph:"14:30" },
              { key:"local",      label:"UH/Local",   ph:"301/Lobby" },
              { key:"prioridade", label:"Prioridade", type:"select", options:[{v:"urgente",l:"🔴 Urgente"},{v:"alto",l:"🟡 Alto"},{v:"normal",l:"🟢 Normal"},{v:"info",l:"⚪ Info"}] },
              { key:"descricao",  label:"Descrição",  ph:"O que aconteceu?",  minW:180 },
              { key:"acao",       label:"Ação Tomada",ph:"O que foi feito?",  minW:150 },
              { key:"responsavel",label:"Resp.",      ph:"Nome" },
              { key:"resolvido",  label:"Resolvido?", type:"toggle" },
            ]}
            rows={tbl("ocorrencias").rows} onAdd={()=>tbl("ocorrencias").add({hora:nowTime()})} onChange={tbl("ocorrencias").chg} onRemove={tbl("ocorrencias").del}
            addLabel="+ Registrar ocorrência"
          />
        </SecCard>
      )}

      {/* MANUTENÇÃO */}
      {s.includes("manutencao") && (
        <SecCard id={`sec-${id}-manutencao`} title="Manutenção & Governança" icon="🔧" cor={cor}>
          <DynTable
            cols={[
              { key:"local",   label:"UH/Local",     ph:"404" },
              { key:"problema",label:"Problema",      ph:"Ar-cond. não funciona",minW:160 },
              { key:"setor",   label:"Setor",         type:"select", options:["Manutenção","Governança","TI","Segurança","Externo"] },
              { key:"hora",    label:"Acionado às",   ph:"10:00" },
              { key:"status",  label:"Status",        type:"status" },
              { key:"obs",     label:"Obs." },
            ]}
            rows={tbl("manutencao").rows} onAdd={()=>tbl("manutencao").add()} onChange={tbl("manutencao").chg} onRemove={tbl("manutencao").del}
            addLabel="+ Registrar chamado"
          />
        </SecCard>
      )}

      {/* CAFÉ DA MANHÃ MADRUGADOR (manhã + noturno) */}
      {s.includes("cafe_madrugador") && (
        <SecCard id={`sec-${id}-cafe_madrugador`} title="Café da Manhã Madrugador" icon="☕" cor={cor}>
          <Row>
            <Input label="Pax previstos" value={data.cafe_pax} onChange={v=>set("cafe_pax",v)} placeholder="Qtd." flex="0 0 130px"/>
            <Input label="Horário de abertura" value={data.cafe_horario} onChange={v=>set("cafe_horario",v)} placeholder="04:30 – 06:30"/>
            <Sel label="Status" value={data.cafe_status} onChange={v=>set("cafe_status",v)} options={["Normal","Grupo grande","Evento especial"]}/>
          </Row>
          <Row>
            <Textarea label="Restrições alimentares / dietas especiais" value={data.cafe_restricoes} onChange={v=>set("cafe_restricoes",v)} placeholder="Ex: UH 201 – sem glúten; UH 310 – vegano…" rows={2}/>
          </Row>
          <Row>
            <Textarea label="Hóspedes com horário especial" value={data.cafe_horarios_esp} onChange={v=>set("cafe_horarios_esp",v)} placeholder="Ex: UH 102 – servir às 03:30 (voo madrugada)…" rows={2}/>
          </Row>
        </SecCard>
      )}

      {/* NO-SHOWS (só noturno) */}
      {s.includes("noshow") && (
        <SecCard id={`sec-${id}-noshow`} title="No-shows" icon="🚫" cor={cor}>
          <DynTable
            cols={[
              { key:"uh",           label:"UH",             ph:"205" },
              { key:"hospede",      label:"Hóspede/Empresa",ph:"Nome",   minW:140 },
              { key:"reserva",      label:"Nº Reserva",     ph:"RES-001" },
              { key:"hora_prev",    label:"Chegada Prev.",  ph:"22:00" },
              { key:"contato",      label:"Contato tentado",ph:"Tel/Email" },
              { key:"acao",         label:"Ação Tomada",    type:"select", options:["Aguardando","Cancelado","Cobrado","Liberado","Realocado"] },
              { key:"obs",          label:"Observações",    ph:"Detalhes…",minW:160 },
            ]}
            rows={tbl("noshows").rows} onAdd={()=>tbl("noshows").add()} onChange={tbl("noshows").chg} onRemove={tbl("noshows").del}
            addLabel="+ Registrar no-show"
          />
          <div style={{ marginTop:18 }}>
            <label style={labelStyle}>📎 Documentos comprobatórios (capturas de tela, e-mails, comprovantes)</label>
            <FileUpload files={data.noshow_files||[]} onChange={v=>set("noshow_files",v)}/>
          </div>
        </SecCard>
      )}

      {/* ENCOMENDAS RECEBIDAS (todos os turnos) */}
      {s.includes("encomendas") && (
        <SecCard id={`sec-${id}-encomendas`} title="Encomendas Recebidas" icon="📦" cor={cor}>
          <DynTable
            cols={[
              { key:"hora",     label:"Hora",           ph:"14:30" },
              { key:"uh",       label:"Nº do Quarto",   ph:"302",   minW:90 },
              { key:"hospede",  label:"Nome do Hóspede",ph:"Nome",  minW:150 },
              { key:"reserva",  label:"Nº da Reserva",  ph:"RES-001",minW:110 },
              { key:"descricao",label:"Descrição",      ph:"Caixa, envelope, flores…",minW:180 },
              { key:"recebido_por",label:"Recebido por",ph:"Recepcionista",minW:130 },
              { key:"entregue", label:"Entregue?",      type:"select", options:[{v:"nao",l:"⏳ Não entregue"},{v:"sim",l:"✅ Entregue"},{v:"tentativa",l:"🔄 Tentativa sem sucesso"}] },
              { key:"hora_entrega",label:"Hora entrega",ph:"15:00" },
            ]}
            rows={tbl("encomendas").rows}
            onAdd={()=>tbl("encomendas").add({ hora:nowTime(), entregue:"nao" })}
            onChange={tbl("encomendas").chg}
            onRemove={tbl("encomendas").del}
            addLabel="+ Registrar encomenda"
          />
          {/* Resumo rápido */}
          {(data.encomendas||[]).length > 0 && (() => {
            const total = (data.encomendas||[]).length;
            const entregues = (data.encomendas||[]).filter(e=>e.entregue==="sim").length;
            const pendentes = (data.encomendas||[]).filter(e=>e.entregue!=="sim").length;
            return (
              <div style={{ display:"flex",gap:10,marginTop:14,flexWrap:"wrap" }}>
                <div style={{ background:"#F3F4F6",borderRadius:8,padding:"8px 14px",fontSize:12,fontWeight:700,color:"#374151",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>📦 Total: {total}</div>
                <div style={{ background:"#DCFCE7",borderRadius:8,padding:"8px 14px",fontSize:12,fontWeight:700,color:"#166534",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>✅ Entregues: {entregues}</div>
                <div style={{ background:"#FEF9C3",borderRadius:8,padding:"8px 14px",fontSize:12,fontWeight:700,color:"#854D0E",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>⏳ Pendentes: {pendentes}</div>
              </div>
            );
          })()}
        </SecCard>
      )}

      {/* MENSAGENS */}
      {s.includes("mensagens") && (
        <SecCard id={`sec-${id}-mensagens`} title="Mensagens & Recados" icon="💬" cor={cor}>
          <Row><Textarea label="Recado para o próximo turno" value={data.recado_proximo} onChange={v=>set("recado_proximo",v)} placeholder="Informe pendências e avisos importantes para quem assume…" rows={3}/></Row>
          <Row><Textarea label="Recados para hóspedes específicos" value={data.recado_hospedes} onChange={v=>set("recado_hospedes",v)} placeholder="UH 301 – ligar para Sr. João às 15h…" rows={2}/></Row>
          <Row><Textarea label="Status dos sistemas / tecnologia" value={data.info_sistemas} onChange={v=>set("info_sistemas",v)} placeholder="Lentidão no PMS, atualização de sistema…" rows={2}/></Row>
          <Row><Textarea label="Comunicados da gerência / avisos internos" value={data.avisos_gerencia} onChange={v=>set("avisos_gerencia",v)} placeholder="Novidades, campanhas, mudanças de procedimento…" rows={2}/></Row>
        </SecCard>
      )}

      {/* ASSINATURAS */}
      <SecCard id={`sec-${id}-assinaturas`} title="Assinaturas de Passagem" icon="✍️" cor={cor}>
        <Assinaturas data={data} set={set} cor={cor}/>
      </SecCard>
    </div>
  );
}

// ─── HISTÓRICO ────────────────────────────────────────────────────────────────
function Historico({ history, onRestore, onDelete }) {
  if (!history||history.length===0) return (
    <div style={{ textAlign:"center",padding:40,color:"#9CA3AF",fontSize:14,fontFamily:"'Plus Jakarta Sans',sans-serif" }}>
      Nenhum turno salvo ainda. Use o botão "Salvar turno" para arquivar uma passagem.
    </div>
  );
  return (
    <div style={{ display:"flex",flexDirection:"column",gap:10 }}>
      {[...history].reverse().map(entry=>{
        const t=TURNOS.find(t=>t.id===entry.turnoId)||TURNOS[0];
        return (
          <div key={entry.id} style={{ display:"flex",alignItems:"center",gap:14,background:"#fff",borderRadius:12,border:"1px solid #E5E7EB",padding:"14px 16px",boxShadow:"0 1px 4px rgba(0,0,0,.04)" }}>
            <span style={{ fontSize:26 }}>{t.emoji}</span>
            <div style={{ flex:1 }}>
              <div style={{ fontWeight:700,fontSize:14,color:"#111827",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>Turno da {t.label} — {fmtDate(entry.data?.data||entry.savedAt?.slice(0,10))}</div>
              <div style={{ fontSize:12,color:"#6B7280",marginTop:2 }}>
                {entry.data?.enc_plantonista&&`Enc.: ${entry.data.enc_plantonista} · `}
                {entry.data?.ass_plantonista&&`Assume: ${entry.data.ass_plantonista} · `}
                Salvo: {new Date(entry.savedAt).toLocaleString("pt-BR")}
              </div>
            </div>
            <div style={{ display:"flex",gap:8 }}>
              <button onClick={()=>onRestore(entry)} style={{ padding:"6px 12px",borderRadius:8,border:"1.5px solid #6366F1",background:"#fff",cursor:"pointer",fontSize:12,fontWeight:700,color:"#6366F1",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>Restaurar</button>
              <button onClick={()=>onDelete(entry.id)} style={{ padding:"6px 10px",borderRadius:8,border:"1.5px solid #E5E7EB",background:"#fff",cursor:"pointer",fontSize:12,color:"#9CA3AF",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>✕</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view,       setView]       = useState("form");
  const [turnoId,    setTurnoId]    = useState("manha");
  const [syncStatus, setSyncStatus] = useState("loading"); // loading | synced | saving | error
  const [forms,      setForms]      = useState({ manha:{data:todayStr()}, tarde:{data:todayStr()}, noturno:{data:todayStr()} });
  const [history,    setHistory]    = useState([]);
  const saveTimer = useRef(null);
  const initialized = useRef(false);

  // ── Load from Supabase on mount ──
  useEffect(() => {
    setSyncStatus("loading");
    Promise.all([sbLoadForms(), sbLoadHistory()]).then(([remForms, remHistory]) => {
      setForms(f => ({
        manha:   remForms?.manha   || f.manha,
        tarde:   remForms?.tarde   || f.tarde,
        noturno: remForms?.noturno || f.noturno,
      }));
      if (remHistory?.length) setHistory(remHistory);
      setSyncStatus("synced");
      initialized.current = true;
    }).catch(() => {
      // fallback to local
      const local = loadLocal();
      if (local.forms) setForms(f => ({ ...f, ...local.forms }));
      if (local.history) setHistory(local.history);
      setSyncStatus("error");
      initialized.current = true;
    });
  }, []);

  // ── Auto-sync forms to Supabase on change ──
  useEffect(() => {
    if (!initialized.current) return;
    setSyncStatus("saving");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await Promise.all(TURNOS.map(t => sbUpsertForm(t.id, forms[t.id])));
        saveLocal({ forms, history });
        setSyncStatus("synced");
      } catch {
        setSyncStatus("error");
      }
    }, 900);
    return () => clearTimeout(saveTimer.current);
  }, [forms]);

  function setField(tid, key, val) { setForms(f => ({ ...f, [tid]: { ...f[tid], [key]: val } })); }

  async function saveToHistory() {
    const entry = { id: genId(), turnoId, savedAt: new Date().toISOString(), data: { ...forms[turnoId] } };
    const newH = [entry, ...history].slice(0, 50);
    setHistory(newH);
    await sbSaveHistory(entry);
    saveLocal({ forms, history: newH });
    alert(`✅ Turno da ${TURNOS.find(t => t.id === turnoId).label} salvo no histórico!`);
  }

  async function deleteHistory(id) {
    setHistory(h => h.filter(e => e.id !== id));
    await sbDeleteEntry(id);
  }

  function clearForm() {
    if (!window.confirm("Limpar todos os campos deste turno?")) return;
    setForms(f => ({ ...f, [turnoId]: { data: todayStr() } }));
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify({ forms, history, exportedAt: new Date().toISOString() }, null, 2)], { type:"application/json" });
    Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `passagem_turno_${todayStr()}.json` }).click();
  }

  const turno = TURNOS.find(t => t.id === turnoId);
  const data  = forms[turnoId];
  const urgentes  = (data.ocorrencias||[]).filter(o => o.prioridade==="urgente" && !o.resolvido).length;
  const pendMaint = (data.manutencao||[]).filter(o => o.status!=="resolvido").length;
  const noshows   = (data.noshows||[]).length;

  return (
    <div style={{ fontFamily:"'Plus Jakarta Sans',sans-serif",background:"#F1F5F9",minHeight:"100vh" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Playfair+Display:wght@700;800&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-track{background:#F1F5F9}
        ::-webkit-scrollbar-thumb{background:#CBD5E1;border-radius:3px}
        input[type="date"]::-webkit-calendar-picker-indicator,input[type="time"]::-webkit-calendar-picker-indicator{opacity:.5;cursor:pointer}
        @media print{.no-print{display:none!important}body{background:white!important}}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
      `}</style>

      {/* TOPBAR */}
      <div className="no-print" style={{ position:"sticky",top:0,zIndex:200,background:"#fff",borderBottom:"1px solid #E5E7EB",boxShadow:"0 1px 6px rgba(0,0,0,.06)" }}>
        <div style={{ maxWidth:1060,margin:"0 auto",padding:"0 16px",display:"flex",alignItems:"center",justifyContent:"space-between",height:58,gap:8,flexWrap:"wrap" }}>
          <div style={{ display:"flex",alignItems:"center",gap:12 }}>
            <div style={{ width:36,height:36,borderRadius:10,background:"linear-gradient(135deg,#6366F1,#8B5CF6)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18 }}>🏨</div>
            <div>
              <div style={{ fontFamily:"'Playfair Display',serif",fontSize:15,color:"#111827",lineHeight:1 }}>Passagem de Turno Online</div>
              <div style={{ fontSize:10,color:"#9CA3AF",letterSpacing:".08em",textTransform:"uppercase" }}>Recepção & Front Desk</div>
            </div>
          </div>
          <div style={{ display:"flex",alignItems:"center",gap:8,flexWrap:"wrap" }}>
            {syncStatus==="loading" && (
              <div style={{ display:"flex",alignItems:"center",gap:6,padding:"4px 12px",borderRadius:20,background:"#EFF6FF",border:"1px solid #BFDBFE" }}>
                <span style={{ fontSize:13,animation:"spin 1s linear infinite",display:"inline-block" }}>⟳</span>
                <span style={{ fontSize:11,fontWeight:700,color:"#1D4ED8" }}>Carregando…</span>
              </div>
            )}
            {syncStatus==="saving" && (
              <div style={{ display:"flex",alignItems:"center",gap:6,padding:"4px 12px",borderRadius:20,background:"#FFF7ED",border:"1px solid #FED7AA" }}>
                <span style={{ fontSize:11 }}>↻</span>
                <span style={{ fontSize:11,fontWeight:700,color:"#9A3412" }}>Sincronizando…</span>
              </div>
            )}
            {syncStatus==="synced" && (
              <div style={{ display:"flex",alignItems:"center",gap:6,padding:"4px 12px",borderRadius:20,background:"#F0FDF4",border:"1px solid #BBF7D0" }}>
                <span style={{ fontSize:11 }}>✓</span>
                <span style={{ fontSize:11,fontWeight:700,color:"#166534" }}>Sincronizado</span>
              </div>
            )}
            {syncStatus==="error" && (
              <div style={{ display:"flex",alignItems:"center",gap:6,padding:"4px 12px",borderRadius:20,background:"#FEF2F2",border:"1px solid #FECACA" }}>
                <span style={{ fontSize:11 }}>⚠</span>
                <span style={{ fontSize:11,fontWeight:700,color:"#991B1B" }}>Offline (local)</span>
              </div>
            )}
            {urgentes>0&&<div style={{ background:"#FEE2E2",color:"#991B1B",borderRadius:20,padding:"4px 10px",fontSize:11,fontWeight:700 }}>🔴 {urgentes} urgente{urgentes>1?"s":""}</div>}
            {turnoId==="noturno"&&noshows>0&&<div style={{ background:"#F3F4F6",color:"#374151",borderRadius:20,padding:"4px 10px",fontSize:11,fontWeight:700 }}>🚫 {noshows} no-show{noshows>1?"s":""}</div>}
            <button onClick={()=>setView(v=>v==="history"?"form":"history")} style={{ padding:"7px 13px",borderRadius:8,border:"1.5px solid #E5E7EB",background:view==="history"?"#6366F1":"#fff",cursor:"pointer",fontSize:12,fontWeight:700,color:view==="history"?"#fff":"#374151",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>📁 Histórico {history.length>0&&`(${history.length})`}</button>
            <button onClick={saveToHistory} style={{ padding:"7px 13px",borderRadius:8,border:"none",background:"#22C55E",cursor:"pointer",fontSize:12,fontWeight:700,color:"#fff",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>💾 Salvar turno</button>
            <button onClick={exportJSON} style={{ padding:"7px 13px",borderRadius:8,border:"1.5px solid #E5E7EB",background:"#fff",cursor:"pointer",fontSize:12,fontWeight:600,color:"#374151",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>⬇ JSON</button>
            <button onClick={()=>window.print()} style={{ padding:"7px 13px",borderRadius:8,border:"none",background:"#1E3A5F",cursor:"pointer",fontSize:12,fontWeight:700,color:"#fff",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>🖨 Imprimir</button>
          </div>
        </div>
        {view==="form"&&(
          <div style={{ maxWidth:1060,margin:"0 auto",padding:"0 16px",display:"flex",gap:2 }}>
            {TURNOS.map(t=>(
              <button key={t.id} onClick={()=>setTurnoId(t.id)} style={{ padding:"11px 18px",border:"none",borderBottom:turnoId===t.id?`3px solid ${t.cor}`:"3px solid transparent",background:"none",cursor:"pointer",fontSize:13,fontWeight:turnoId===t.id?700:500,color:turnoId===t.id?t.cor:"#6B7280",fontFamily:"'Plus Jakarta Sans',sans-serif",display:"flex",alignItems:"center",gap:7,transition:"all .15s" }}>
                <span style={{ fontSize:15 }}>{t.emoji}</span>
                <span>{t.label}</span>
                <span style={{ fontSize:11,background:t.badge,color:t.badgeText,padding:"2px 8px",borderRadius:20,fontWeight:700 }}>{t.horario}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* MAIN CONTENT */}
      <div style={{ maxWidth:1060,margin:"0 auto",padding:"20px 16px 40px" }}>
        {view==="history"?(
          <div>
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20 }}>
              <h2 style={{ fontFamily:"'Playfair Display',serif",fontSize:22,color:"#111827" }}>Histórico de Turnos</h2>
              {history.length>0&&<button onClick={()=>{if(window.confirm("Apagar todo o histórico?"))setHistory([]);}} style={{ padding:"6px 12px",borderRadius:8,border:"1.5px solid #FCA5A5",background:"#fff",cursor:"pointer",fontSize:12,color:"#EF4444",fontFamily:"'Plus Jakarta Sans',sans-serif",fontWeight:600 }}>Limpar histórico</button>}
            </div>
            <Historico history={history} onRestore={entry=>{setForms(f=>({...f,[entry.turnoId]:entry.data}));setTurnoId(entry.turnoId);setView("form");}} onDelete={deleteHistory}/>
          </div>
        ):(
          <>
            {/* Banner do turno */}
            <div style={{ background:`linear-gradient(135deg,${turno.gradFrom}22,${turno.gradTo}10)`,border:`1.5px solid ${turno.cor}30`,borderRadius:16,padding:"18px 22px",marginBottom:18,display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:14 }}>
              <div style={{ display:"flex",alignItems:"center",gap:14 }}>
                <div style={{ width:54,height:54,borderRadius:14,background:`linear-gradient(135deg,${turno.gradFrom},${turno.gradTo})`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:28,boxShadow:`0 4px 14px ${turno.cor}40` }}>{turno.emoji}</div>
                <div>
                  <div style={{ fontFamily:"'Playfair Display',serif",fontSize:24,color:"#111827",lineHeight:1.1 }}>Turno da {turno.label}</div>
                  <div style={{ fontSize:13,color:"#6B7280",marginTop:3 }}>{turno.horario} · {fmtDate(data.data)}</div>
                </div>
              </div>
              <div style={{ display:"flex",flexDirection:"column",gap:8,minWidth:220 }}>
                <Progress formData={data} turnoId={turnoId}/>
                <div style={{ display:"flex",gap:8,flexWrap:"wrap" }}>
                  {urgentes>0&&<span style={{ fontSize:11,background:"#FEE2E2",color:"#991B1B",padding:"3px 10px",borderRadius:20,fontWeight:700 }}>🔴 {urgentes} urgente{urgentes>1?"s":""}</span>}
                  {pendMaint>0&&<span style={{ fontSize:11,background:"#FEF9C3",color:"#854D0E",padding:"3px 10px",borderRadius:20,fontWeight:700 }}>🔧 {pendMaint} pendente{pendMaint>1?"s":""}</span>}
                  {turnoId==="noturno"&&noshows>0&&<span style={{ fontSize:11,background:"#F3F4F6",color:"#374151",padding:"3px 10px",borderRadius:20,fontWeight:700 }}>🚫 {noshows} no-show{noshows>1?"s":""}</span>}
                </div>
              </div>
              <button onClick={clearForm} style={{ padding:"6px 13px",borderRadius:8,border:"1.5px solid #E5E7EB",background:"#fff",cursor:"pointer",fontSize:12,color:"#6B7280",fontFamily:"'Plus Jakarta Sans',sans-serif" }}>🗑 Limpar</button>
            </div>

            {/* Navegação rápida */}
            <div className="no-print" style={{ display:"flex",flexWrap:"wrap",gap:6,marginBottom:18 }}>
              {SECOES[turnoId].map(s=>(
                <a key={s} href={`#sec-${turnoId}-${s}`} style={{ padding:"5px 12px",borderRadius:20,background:"#fff",border:"1.5px solid #E5E7EB",fontSize:12,color:"#6B7280",fontWeight:600,textDecoration:"none",fontFamily:"'Plus Jakarta Sans',sans-serif",display:"inline-flex",alignItems:"center",gap:4,transition:"all .12s" }} onMouseEnter={e=>{e.currentTarget.style.borderColor=turno.cor;e.currentTarget.style.color=turno.badgeText;e.currentTarget.style.background=turno.badge;}} onMouseLeave={e=>{e.currentTarget.style.borderColor="#E5E7EB";e.currentTarget.style.color="#6B7280";e.currentTarget.style.background="#fff";}}>
                  {SECAO_META[s].icon} {SECAO_META[s].label}
                </a>
              ))}
            </div>

            <TurnoForm turno={turno} data={data} set={(k,v)=>setField(turnoId,k,v)}/>

            <div style={{ textAlign:"center",color:"#CBD5E1",fontSize:12,paddingTop:10 }}>
              Uso Interno — Confidencial · {new Date().toLocaleDateString("pt-BR",{weekday:"long",year:"numeric",month:"long",day:"numeric"})}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
