\
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, BarChart, Bar, AreaChart, Area } from "recharts";
import { Download, Upload, Trash2, Edit3, Moon, Sun, Loader2, ShieldCheck } from "lucide-react";

const LS_KEY = "health-tracker-v1";

const todayStr = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const prettyDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString();

function download(filename, text) {
  const element = document.createElement("a");
  const file = new Blob([text], { type: "application/octet-stream" });
  element.href = URL.createObjectURL(file);
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  element.remove();
}

function entriesToCSV(entries) {
  const header = [
    "date","weight","waist","sleepHours","sleepQuality","alcohol","alcoholType","alcoholDose","activity","energy","craving","comment"
  ];
  const rows = entries.map(e => [
    e.date,
    e.weight ?? "",
    e.waist ?? "",
    e.sleepHours ?? "",
    e.sleepQuality ?? "",
    e.alcohol ? "yes" : "no",
    e.alcoholType ?? "",
    e.alcoholDose ?? "",
    (e.activity || "").replaceAll("\\n"," "),
    e.energy ?? "",
    e.craving ?? "",
    (e.comment || "").replaceAll("\\n"," ")
  ]);
  return [header, ...rows].map(r => r.map(x => `"${String(x).replaceAll('"','""')}"`).join(",")).join("\\n");
}

function csvToEntries(csv) {
  const lines = csv.trim().split(/\\r?\\n/);
  const header = lines.shift().split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s=>s.replaceAll('"',''));
  return lines.map(line => {
    const cols = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s=>s.replaceAll('"',''));
    const obj = {};
    header.forEach((h,i)=> obj[h] = cols[i]);
    return {
      date: obj.date,
      weight: obj.weight ? Number(obj.weight) : "",
      waist: obj.waist ? Number(obj.waist) : "",
      sleepHours: obj.sleepHours ? Number(obj.sleepHours) : "",
      sleepQuality: obj.sleepQuality || "",
      alcohol: (obj.alcohol||"").toLowerCase().startsWith("y"),
      alcoholType: obj.alcoholType || "",
      alcoholDose: obj.alcoholDose || "",
      activity: obj.activity || "",
      energy: obj.energy ? Number(obj.energy) : "",
      craving: obj.craving ? Number(obj.craving) : "",
      comment: obj.comment || "",
    };
  });
}

const Label = ({children, htmlFor, className=""}) => (
  <label htmlFor={htmlFor} className={`block text-sm font-medium mb-1 ${className}`}>{children}</label>
)
const Input = ({className="", ...props}) => (
  <input className={`w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-zinc-900 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 ${className}`} {...props} />
)
const Select = ({className="", children, ...props}) => (
  <select className={`w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-zinc-900 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 ${className}`} {...props}>{children}</select>
)
const Textarea = ({className="", ...props}) => (
  <textarea className={`w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-zinc-900 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 ${className}`} {...props} />
)
const Button = ({children, variant="primary", className="", ...props}) => {
  const base = "inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-semibold transition active:scale-[.98]";
  const styles = {
    primary: "bg-indigo-600 hover:bg-indigo-700 text-white shadow",
    ghost: "bg-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-300 dark:border-zinc-700",
    danger: "bg-red-600 hover:bg-red-700 text-white",
  }[variant];
  return <button className={`${base} ${styles} ${className}`} {...props}>{children}</button>
}
const Card = ({children, className=""}) => (
  <div className={`rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/70 backdrop-blur p-4 shadow-sm ${className}`}>{children}</div>
)
const SectionTitle = ({children}) => (
  <h2 className="text-xl font-semibold tracking-tight mb-3">{children}</h2>
)

export default function App() {
  const [entries, setEntries] = useState([]);
  const [theme, setTheme] = useState(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const [editingDate, setEditingDate] = useState(null);
  const [pwaStatus, setPwaStatus] = useState('init');
  const fileRef = useRef(null);
  const csvRef = useRef(null);

  useEffect(() => {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      try { setEntries(JSON.parse(raw)); } catch {}
    }
  }, []);
  useEffect(() => {
    localStorage.setItem(LS_KEY, JSON.stringify(entries));
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [entries, theme]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(() => setPwaStatus('ready')).catch(()=> setPwaStatus('error'));
    } else {
      setPwaStatus('unsupported');
    }
  }, []);

  const sorted = useMemo(() => [...entries].sort((a,b)=>a.date.localeCompare(b.date)), [entries]);

  const stats = useMemo(() => {
    const noAlcohol = sorted.filter(e=>!e.alcohol).length;
    const total = sorted.length;
    const firstWeight = sorted.find(e=>e.weight!=="" && e.weight!=null)?.weight;
    const lastWeight = [...sorted].reverse().find(e=>e.weight!=="" && e.weight!=null)?.weight;
    const delta = (firstWeight!=null && lastWeight!=null) ? (lastWeight - firstWeight) : null;

    const byDate = Object.fromEntries(sorted.map(e=>[e.date, e]));
    let streak = 0;
    let d = new Date();
    for (let i=0;i<365;i++) {
      const iso = d.toISOString().slice(0,10);
      if (!byDate[iso]) break;
      if (byDate[iso].alcohol) break;
      streak++;
      d.setDate(d.getDate()-1);
    }
    const maxStreak = (()=>{
      let max = 0, cur = 0;
      let start = sorted[0]?.date ? new Date(sorted[0].date) : null;
      let end = sorted[sorted.length-1]?.date ? new Date(sorted[sorted.length-1].date) : null;
      if (!start || !end) return 0;
      for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate()+1)){
        const iso = dt.toISOString().slice(0,10);
        const e = byDate[iso];
        if (e && !e.alcohol) { cur++; max = Math.max(max, cur);} else { cur=0; }
      }
      return max;
    })();

    const avgEnergy = (()=>{
      const vals = sorted.map(e=>Number(e.energy)).filter(n=>!Number.isNaN(n) && n!==0);
      return vals.length ? (vals.reduce((a,b)=>a+b,0)/vals.length) : null;
    })();

    const avgSleep = (()=>{
      const vals = sorted.map(e=>Number(e.sleepHours)).filter(n=>!Number.isNaN(n) && n!==0);
      return vals.length ? (vals.reduce((a,b)=>a+b,0)/vals.length) : null;
    })();

    return { noAlcohol, total, delta, avgEnergy, avgSleep, streak, maxStreak };
  }, [sorted]);

  const chartData = useMemo(()=> sorted.map(e=>({
    date: e.date,
    "Вес": e.weight ? Number(e.weight) : null,
    "Талия": e.waist ? Number(e.waist) : null,
    "Энергия": e.energy ? Number(e.energy) : null,
    "Тяга": e.craving ? Number(e.craving) : null,
    "Алкоголь": e.alcohol ? 1 : 0,
  })), [sorted]);

  const onSave = (entry) => {
    setEntries(prev => {
      const others = prev.filter(e=>e.date !== entry.date);
      return [...others, entry];
    });
    setEditingDate(null);
  };

  const onEdit = (date) => setEditingDate(date);
  const onDelete = (date) => {
    if (!confirm("Удалить запись?")) return;
    setEntries(prev => prev.filter(e=>e.date!==date));
  };

  const importJSON = (text) => {
    try {
      const arr = JSON.parse(text);
      if (!Array.isArray(arr)) throw new Error("Неверный формат");
      setEntries(arr);
      alert("Импортировано успешно");
    } catch (e) {
      alert("Ошибка импорта: " + e.message);
    }
  };

  const exportJSON = () => download("tracker-data.json", JSON.stringify(sorted, null, 2));
  const exportCSV = () => download("tracker-data.csv", entriesToCSV(sorted));

  const onCSVImport = (text) => {
    try {
      const arr = csvToEntries(text);
      const map = new Map(entries.map(e=>[e.date, e]));
      arr.forEach(e=> map.set(e.date, e));
      setEntries(Array.from(map.values()));
      alert("CSV импортирован");
    } catch (e) {
      alert("Ошибка CSV: "+e.message);
    }
  };

  const addDemo = () => {
    if (!confirm("Добавить демо-данные? Текущие записи сохранятся.")) return;
    const base = new Date();
    const demo = Array.from({length: 14}).map((_,i)=>{
      const d = new Date(base); d.setDate(d.getDate()-13+i);
      const iso = d.toISOString().slice(0,10);
      const alcohol = Math.random() < 0.35 ? true : false;
      return {
        date: iso,
        weight: 86 + (Math.random()*1.2 - 0.6) - (i*0.05),
        waist: 101 + (Math.random()*1.2 - 0.6) - (i*0.06),
        sleepHours: 6 + Math.round(Math.random()*4),
        sleepQuality: ["плохой","средний","хороший"][Math.floor(Math.random()*3)],
        alcohol,
        alcoholType: alcohol ? (["пиво","вино","крепкий"][Math.floor(Math.random()*3)]) : "",
        alcoholDose: alcohol ? (Math.random()<0.5?"500 мл":"250 мл") : "",
        activity: Math.random()<0.6?"зал/вело/прогулка":"",
        energy: 5 + Math.round(Math.random()*5),
        craving: 3 + Math.round(Math.random()*6),
        comment: "",
      };
    });
    setEntries(prev => {
      const map = new Map(prev.map(e=>[e.date, e]));
      demo.forEach(e=> map.set(e.date, e));
      return Array.from(map.values());
    });
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-zinc-50 to-indigo-50 dark:from-black dark:to-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="max-w-6xl mx-auto px-4 py-6">
        <header className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Трекер: Сон • Алкоголь • Вес</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Локальное хранение данных. Работает офлайн (PWA). Добавь на экран «Домой» на iPhone через Safari → Поделиться → На экран «Домой».</p>
          </div>
          <div className="flex items-center gap-2">
            <PwaBadge status={pwaStatus} />
            <Button variant="ghost" onClick={()=>setTheme(theme==='dark'?'light':'dark')} title="Переключить тему">
              {theme==='dark'? <Sun size={18}/> : <Moon size={18}/>}
              <span className="hidden sm:inline">Тема</span>
            </Button>
            <Button variant="ghost" onClick={addDemo}>Демо‑данные</Button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2">
            <SectionTitle>{editingDate? `Редактировать запись за ${prettyDate(editingDate)}` : "Добавить запись"}</SectionTitle>
            <EntryForm
              key={editingDate||'new'}
              initial={entries.find(e=>e.date===editingDate) || { date: todayStr(), weight:"", waist:"", sleepHours:"", sleepQuality:"средний", alcohol:false, alcoholType:"", alcoholDose:"", activity:"", energy:5, craving:5, comment:"" }}
              onSave={onSave}
            />
          </Card>

          <Card>
            <SectionTitle>Итоги</SectionTitle>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Stat label="Записей" value={stats.total} />
              <Stat label="Трезвых дней" value={stats.noAlcohol} />
              <Stat label="Текущая серия" value={`${stats.streak} дн.`} />
              <Stat label="Лучшая серия" value={`${stats.maxStreak} дн.`} />
              <Stat label="Средн. сон" value={stats.avgSleep? `${stats.avgSleep.toFixed(1)} ч` : "—"} />
              <Stat label="Средн. энергия" value={stats.avgEnergy? stats.avgEnergy.toFixed(1) : "—"} />
              <Stat label="Δ вес" value={stats.delta!=null? `${stats.delta>0?'+':''}${stats.delta.toFixed(1)} кг` : "—"} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={exportJSON}><Download size={16}/> Экспорт JSON</Button>
              <Button onClick={exportCSV}><Download size={16}/> Экспорт CSV</Button>
              <Button variant="ghost" onClick={()=>fileRef.current?.click()}><Upload size={16}/> Импорт JSON</Button>
              <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={async(e)=>{
                const file = e.target.files?.[0]; if(!file) return; const text = await file.text(); importJSON(text); e.target.value="";
              }}/>
              <Button variant="ghost" onClick={()=>csvRef.current?.click()}><Upload size={16}/> Импорт CSV</Button>
              <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={async(e)=>{
                const file = e.target.files?.[0]; if(!file) return; const text = await file.text(); onCSVImport(text); e.target.value="";
              }}/>
            </div>
          </Card>

          <Card className="lg:col-span-3">
            <SectionTitle>Графики</SectionTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="h-64">
                <h3 className="text-sm font-semibold mb-2">Вес и талия</h3>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{fontSize:12}}/>
                    <YAxis tick={{fontSize:12}} domain={["auto","auto"]}/>
                    <Tooltip/>
                    <Legend />
                    <Line type="monotone" dataKey="Вес" dot={false} strokeWidth={2}/>
                    <Line type="monotone" dataKey="Талия" dot={false} strokeWidth={2}/>
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="h-64">
                <h3 className="text-sm font-semibold mb-2">Энергия и тяга</h3>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{fontSize:12}}/>
                    <YAxis tick={{fontSize:12}}/>
                    <Tooltip/>
                    <Legend />
                    <Bar dataKey="Энергия" />
                    <Bar dataKey="Тяга" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="h-64 md:col-span-2">
                <h3 className="text-sm font-semibold mb-2">Алкоголь по дням (0/1)</h3>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{fontSize:12}}/>
                    <YAxis tick={{fontSize:12}} domain={[0,1]} allowDecimals={false}/>
                    <Tooltip/>
                    <Area type="monotone" dataKey="Алкоголь" fillOpacity={0.3} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-3">
            <SectionTitle>Журнал</SectionTitle>
            <EntriesTable data={sorted} onEdit={onEdit} onDelete={onDelete} />
          </Card>

          <Card className="lg:col-span-3 text-xs text-zinc-600 dark:text-zinc-400">
            <p>Подсказки: ежедневная запись занимает 30–60 секунд. Если запись за день уже есть — форма заполнится автоматически при выборе этой даты. Чтобы использовать приложение как «псевдо‑мобильное», добавь ярлык на домашний экран из меню браузера (Safari → Поделиться → На экран «Домой»).</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function PwaBadge({ status }){
  const map = {
    ready: { text: 'Офлайн готово', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
    error: { text: 'PWA ошибка', cls: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300' },
    unsupported: { text: 'PWA не поддерживается', cls: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
    init: { text: 'PWA…', cls: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
  }[status || 'init'];
  return (
    <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-2xl text-xs font-semibold ${map.cls}`}>
      <ShieldCheck size={14}/> {map.text}
    </span>
  );
}

function Stat({label, value}) {
  return (
    <div className="rounded-2xl bg-zinc-100 dark:bg-zinc-800/60 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</div>
      <div className="text-base font-semibold">{value}</div>
    </div>
  );
}

function EntryForm({ initial, onSave }){
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);

  const set = (k,v)=> setForm(prev=>({...prev,[k]:v}))

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const cleaned = {
      ...form,
      weight: form.weight === "" ? "" : Number(form.weight),
      waist: form.waist === "" ? "" : Number(form.waist),
      sleepHours: form.sleepHours === "" ? "" : Number(form.sleepHours),
      energy: form.energy === "" ? "" : Number(form.energy),
      craving: form.craving === "" ? "" : Number(form.craving),
    };
    onSave(cleaned);
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div>
        <Label htmlFor="date">Дата</Label>
        <Input id="date" type="date" value={form.date} onChange={e=>set('date', e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="weight">Вес, кг</Label>
          <Input id="weight" type="number" step="0.1" value={form.weight} onChange={e=>set('weight', e.target.value)} placeholder="например 86.4"/>
        </div>
        <div>
          <Label htmlFor="waist">Талия, см</Label>
          <Input id="waist" type="number" step="0.1" value={form.waist} onChange={e=>set('waist', e.target.value)} placeholder="например 101"/>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="sleepHours">Сон, часов</Label>
          <Input id="sleepHours" type="number" step="0.1" value={form.sleepHours} onChange={e=>set('sleepHours', e.target.value)} placeholder="например 7.5"/>
        </div>
        <div>
          <Label htmlFor="sleepQuality">Качество сна</Label>
          <Select id="sleepQuality" value={form.sleepQuality} onChange={e=>set('sleepQuality', e.target.value)}>
            <option value="плохой">плохой</option>
            <option value="средний">средний</option>
            <option value="хороший">хороший</option>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 items-end">
        <div>
          <Label>Алкоголь</Label>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2">
              <input type="radio" name="alc" checked={!form.alcohol} onChange={()=>set('alcohol', false)} />
              <span>нет</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="alc" checked={form.alcohol} onChange={()=>set('alcohol', true)} />
              <span>да</span>
            </label>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="alctype">Тип</Label>
            <Select id="alctype" disabled={!form.alcohol} value={form.alcoholType} onChange={e=>set('alcoholType', e.target.value)}>
              <option value="">—</option>
              <option value="пиво">пиво</option>
              <option value="вино">вино</option>
              <option value="крепкий">крепкий</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="alcdose">Доза</Label>
            <Input id="alcdose" disabled={!form.alcohol} value={form.alcoholDose} onChange={e=>set('alcoholDose', e.target.value)} placeholder="напр. 500 мл" />
          </div>
        </div>
      </div>

      <div>
        <Label htmlFor="activity">Спорт/активность</Label>
        <Input id="activity" value={form.activity} onChange={e=>set('activity', e.target.value)} placeholder="зал, вело, прогулка…"/>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="energy">Энергия (1–10)</Label>
          <Input id="energy" type="number" min={1} max={10} value={form.energy} onChange={e=>set('energy', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="craving">Тяга к алкоголю (1–10)</Label>
          <Input id="craving" type="number" min={1} max={10} value={form.craving} onChange={e=>set('craving', e.target.value)} />
        </div>
      </div>

      <div className="md:col-span-2">
        <Label htmlFor="comment">Комментарий</Label>
        <Textarea id="comment" rows={2} value={form.comment} onChange={e=>set('comment', e.target.value)} placeholder="стресс/праздник/еда и т.п."/>
      </div>

      <div className="md:col-span-2 flex items-center gap-3 mt-2">
        <Button type="submit" disabled={saving}>{saving ? (<><Loader2 className="animate-spin" size={16}/> Сохранение…</>) : "Сохранить"}</Button>
        <span className="text-xs text-zinc-500">Совет: если запись за эту дату уже есть — она будет перезаписана.</span>
      </div>
    </form>
  );
}

function EntriesTable({ data, onEdit, onDelete }){
  if (!data.length) return <div className="text-sm text-zinc-500">Записей пока нет. Добавь первую запись выше 👆</div>;
  return (
    <div className="overflow-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
      <table className="min-w-full text-sm">
        <thead className="bg-zinc-100 dark:bg-zinc-900">
          <tr className="text-left">
            {["Дата","Вес","Талия","Сон (ч)","Качество","Алк.","Тип","Доза","Активность","Энергия","Тяга","Комментарий",""].map((h,i)=>(<th key={i} className="px-3 py-2 whitespace-nowrap">{h}</th>))}
          </tr>
        </thead>
        <tbody>
          {[...data].reverse().map((e)=> (
            <tr key={e.date} className="border-t border-zinc-100 dark:border-zinc-800">
              <td className="px-3 py-1 whitespace-nowrap font-medium">{prettyDate(e.date)}</td>
              <td className="px-3 py-1">{e.weight!==""? e.weight: "—"}</td>
              <td className="px-3 py-1">{e.waist!==""? e.waist: "—"}</td>
              <td className="px-3 py-1">{e.sleepHours!==""? e.sleepHours: "—"}</td>
              <td className="px-3 py-1">{e.sleepQuality || "—"}</td>
              <td className="px-3 py-1">{e.alcohol? "да":"нет"}</td>
              <td className="px-3 py-1">{e.alcohol? (e.alcoholType||"—"):"—"}</td>
              <td className="px-3 py-1">{e.alcohol? (e.alcoholDose||"—"):"—"}</td>
              <td className="px-3 py-1">{e.activity || "—"}</td>
              <td className="px-3 py-1">{e.energy!==""? e.energy: "—"}</td>
              <td className="px-3 py-1">{e.craving!==""? e.craving: "—"}</td>
              <td className="px-3 py-1 max-w-[300px] truncate" title={e.comment}>{e.comment || "—"}</td>
              <td className="px-3 py-1 whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <button className="inline-flex items-center gap-2 rounded-2xl px-3 py-1 text-sm border" onClick={()=>onEdit(e.date)} title="Редактировать"><Edit3 size={16}/>Ред.</button>
                  <button className="inline-flex items-center gap-2 rounded-2xl px-3 py-1 text-sm border text-red-600" onClick={()=>onDelete(e.date)} title="Удалить"><Trash2 size={16}/>Удал.</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
