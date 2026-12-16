import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Chess } from 'chess.js';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, BookOpen, BrainCircuit,
  CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3,
  Crown, Flame, GraduationCap, LayoutDashboard, Link2, Menu, MoreHorizontal,
  Play, Plus, Puzzle, Search, Settings2, ShieldCheck, Sparkles, Target, TrendingUp,
  Trophy, Upload, X, Zap
} from 'lucide-react';
import './styles.css';

const nav = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'repertoire', label: 'My repertoire', icon: BookOpen },
  { id: 'analysis', label: 'Game analysis', icon: BrainCircuit },
  { id: 'puzzles', label: 'Puzzle trainer', icon: Puzzle },
  { id: 'drills', label: 'Opening drills', icon: Target },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
];
const openings = [
  { name: 'Sicilian Najdorf', side: 'Black', code: 'B90', score: '54%', tag: 'Main weapon', tone: 'green', detail: 'Dynamic counterplay · sharp theoretical positions' },
  { name: 'Ruy Lopez — Berlin', side: 'Black', code: 'C65', score: '51%', tag: 'Solid choice', tone: 'blue', detail: 'Strategic endgames · resilient structure' },
  { name: 'Catalan Opening', side: 'White', code: 'E04', score: '58%', tag: 'Recommended', tone: 'gold', detail: 'Long-term pressure · positional squeeze' },
];
const tasks = [
  { title: 'Najdorf: English Attack', subtitle: 'Move 12 · Find the critical resource', time: '6 min', kind: 'Repertoire' },
  { title: 'Rook endgame technique', subtitle: 'Defensive setup · 2 positions', time: '5 min', kind: 'Calculation' },
  { title: 'Your recurring miss: ...Nxe4', subtitle: 'From 4 games · spaced repetition', time: '4 min', kind: 'Weakness' },
];
const puzzleFen = 'r2q1rk1/pp2bppp/2n1pn2/2pp4/3P4/2P1PN2/PP1NBPPP/R1BQ1RK1 w - - 0 9';

function App() {
  const [page, setPage] = useState('overview');
  const [connected, setConnected] = useState({ lichess: false, chesscom: false });
  const [modal, setModal] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [notice, setNotice] = useState('');
  const [puzzleChoice, setPuzzleChoice] = useState('');
  const [puzzleDone, setPuzzleDone] = useState(false);
  const [fenIndex, setFenIndex] = useState(0);
  const [mobileNav, setMobileNav] = useState(false);
  const [period, setPeriod] = useState('30 days');
  const active = nav.find(n => n.id === page);
  const connectedCount = Number(connected.lichess) + Number(connected.chesscom);

  const connect = (platform) => {
    if (platform === 'lichess') {
      setNotice('Lichess OAuth is not configured yet. Add the server OAuth client credentials to enable secure account linking.');
    } else {
      setNotice('Chess.com public game import can be enabled with a username. Full private account authorization is not offered by its public games API.');
    }
  };
  const importChessCom = () => {
    if (!username.trim()) { setNotice('Enter your Chess.com username to continue.'); return; }
    setConnected(v => ({ ...v, chesscom: true }));
    setNotice('Username saved for the Chess.com import prototype. Live game sync will activate when the backend importer is configured.');
    setModal(false);
  };
  const startPuzzle = () => { setPuzzleChoice(''); setPuzzleDone(false); setPage('puzzles'); };
  const title = active?.label || 'Overview';

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Crown size={19}/></div><div><div className="brand-name">GM<span>LINES</span></div><div className="brand-sub">YOUR PERSONAL CHESS COACH</div></div><button className="icon-btn mobile-close" onClick={()=>setMobileNav(false)}><X size={18}/></button></div>
      <div className="profile-card"><div className="avatar">GM</div><div className="profile-meta"><strong>Grandmaster track</strong><span>2200+ · Advanced</span></div><ChevronDown size={15} className="muted"/></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{nav.map(item => { const Icon=item.icon; return <button key={item.id} className={`nav-item ${page===item.id?'active':''}`} onClick={()=>{setPage(item.id);setMobileNav(false);}}><Icon size={18}/><span>{item.label}</span>{item.id==='drills'&&<span className="nav-count">3</span>}</button>; })}</nav>
      <div className="sidebar-bottom">
        <div className="sync-card"><div className="sync-top"><span className="live-dot"/><span>ACCOUNT CONNECTIONS</span></div><div className="sync-row"><span>Chess.com</span><span className={connected.chesscom?'status-on':'status-off'}>{connected.chesscom?'Linked':'Not linked'}</span></div><div className="sync-row"><span>Lichess</span><span className={connected.lichess?'status-on':'status-off'}>{connected.lichess?'Linked':'Not linked'}</span></div><button className="connect-small" onClick={()=>setModal(true)}><Plus size={14}/> Connect account</button></div>
        <button className="nav-item settings" onClick={()=>setNotice('Settings will include engine depth, training preferences and privacy controls.')}><Settings2 size={18}/>Settings</button>
        <div className="sidebar-foot">BUILT FOR THE NEXT LEVEL <span>v2.0 concept</span></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar"><button className="icon-btn mobile-menu" onClick={()=>setMobileNav(true)}><Menu size={20}/></button><div className="breadcrumb">GM LINES <ChevronRight size={14}/> <strong>{title}</strong></div><div className="top-actions"><div className="engine-pill"><span className="engine-dot"/> ENGINE READY</div><button className="icon-btn search-btn" onClick={()=>setNotice('Search across your games, openings and training positions.')}><Search size={18}/></button><button className="avatar small-avatar" onClick={()=>setModal(true)}>GM</button></div></header>
      <div className="content">
        {notice && <div className="notice"><CircleHelp size={17}/><span>{notice}</span><button onClick={()=>setNotice('')}><X size={16}/></button></div>}
        {page==='overview' && <Overview setPage={setPage} connectedCount={connectedCount} startPuzzle={startPuzzle} period={period} setPeriod={setPeriod}/>}
        {page==='repertoire' && <Repertoire/>}
        {page==='analysis' && <Analysis connectedCount={connectedCount} setModal={setModal}/>}
        {page==='puzzles' && <Puzzles choice={puzzleChoice} setChoice={setPuzzleChoice} done={puzzleDone} setDone={setPuzzleDone}/>}
        {page==='drills' && <Drills/>}
        {page==='progress' && <Progress period={period} setPeriod={setPeriod}/>}
      </div>
    </main>
    {modal && <div className="modal-backdrop" onClick={()=>setModal(false)}><div className="connect-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">PERSONALISE YOUR COACH</div><h2>Connect your chess accounts</h2><p>Bring your games into one training space.</p></div><button className="icon-btn" onClick={()=>setModal(false)}><X size={19}/></button></div>
      <div className="provider"><div className="provider-logo lichess-logo">♞</div><div className="provider-copy"><strong>Lichess</strong><span>Secure OAuth · Import rated games</span></div><button className="outline-btn" onClick={()=>connect('lichess')}>Connect <ArrowUpRight size={14}/></button></div>
      <div className="provider"><div className="provider-logo chess-logo">♟</div><div className="provider-copy"><strong>Chess.com</strong><span>Public game archive · Username import</span></div><button className="outline-btn" onClick={()=>{setModal(false);setNotice('Enter a Chess.com username in the account setup panel when backend import is enabled.');}}>Set up <ArrowRight size={14}/></button></div>
      <div className="modal-note"><ShieldCheck size={16}/><span>Read-only access is the goal. GM Lines will never make moves or change your chess accounts.</span></div>
      <button className="text-btn" onClick={()=>setModal(false)}>I'll connect these later</button>
    </div></div>}
  </div>;
}

function PageHeading({eyebrow, title, description, action, onAction}) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action&&<button className="primary-btn" onClick={onAction}>{action}<ArrowRight size={16}/></button>}</div>;
}
function Overview({setPage,connectedCount,startPuzzle,period,setPeriod}) {
  return <>
    <PageHeading eyebrow="TUESDAY, 16 DECEMBER · TRAIN WITH INTENT" title={<>Good evening, <em>Grandmaster.</em></>} description="Your next edge starts with understanding your own games." action="Start training" onAction={()=>setPage('drills')}/>
    <div className="hero-panel"><div className="hero-copy"><div className="hero-kicker"><Sparkles size={14}/> YOUR TRAINING BRIEFING</div><h2>Sharpen the details.<br/><i>Own the position.</i></h2><p>Your advanced training plan is ready. Focus on critical opening decisions, calculation accuracy and converting small advantages.</p><div className="hero-actions"><button className="light-btn" onClick={()=>setPage('drills')}><Play size={15} fill="currentColor"/> Continue training</button><button className="hero-link" onClick={()=>setPage('analysis')}>View game insights <ArrowRight size={15}/></button></div></div><div className="hero-graphic"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-chess">♞</div><div className="graphic-tag"><span className="live-dot"/> YOUR REPERTOIRE, EVOLVING</div></div><div className="hero-index">01 <span>/ 04</span></div></div>
    <div className="section-row"><div><div className="eyebrow">YOUR PERFORMANCE</div><h2 className="section-title">The bigger picture</h2></div><select className="period-select" value={period} onChange={e=>setPeriod(e.target.value)}><option>7 days</option><option>30 days</option><option>90 days</option></select></div>
    <div className="metric-grid"><Metric icon={Activity} label="Games analysed" value="—" detail={connectedCount?'Waiting for first sync':'Connect an account to begin'} trend="neutral"/><Metric icon={Target} label="Opening accuracy" value="—" detail="Calculated from your games" trend="neutral"/><Metric icon={Flame} label="Training streak" value="0 days" detail="Your first session starts today" trend="neutral"/><Metric icon={Trophy} label="Positions mastered" value="0" detail="Build your knowledge base" trend="neutral"/></div>
    <div className="dashboard-grid"><div className="panel training-panel"><div className="panel-heading"><div><div className="eyebrow">BUILT AROUND YOUR PLAY</div><h3>Today's training</h3></div><span className="subtle-count">25 MIN</span></div><div className="task-list">{tasks.map((t,i)=><div className="task" key={t.title}><div className={`task-icon task-${i}`}>{i===0?<BookOpen size={18}/>:i===1?<Zap size={18}/>:<Target size={18}/>}</div><div className="task-copy"><strong>{t.title}</strong><span>{t.subtitle}</span></div><div className="task-time"><span>{t.time}</span><button className="round-arrow" onClick={()=>setPage(i===2?'drills':'puzzles')}><ArrowUpRight size={16}/></button></div></div>)}</div><button className="panel-footer-btn" onClick={()=>setPage('drills')}>View full training plan <ArrowRight size={15}/></button></div>
    <div className="panel connect-panel"><div className="panel-heading"><div><div className="eyebrow">YOUR CHESS DATA</div><h3>Connect your accounts</h3></div><Link2 size={18} className="muted"/></div><p>Import your recent games to unlock personalised opening insights, mistake detection and repertoire recommendations.</p><div className="account-line"><span className="account-symbol">♞</span><div><strong>Lichess</strong><small>OAuth connection</small></div><span className="not-linked">Not linked</span></div><div className="account-line"><span className="account-symbol chess">♟</span><div><strong>Chess.com</strong><small>Game archive import</small></div><span className="not-linked">Not linked</span></div><button className="dark-outline-btn" onClick={()=>setPage('analysis')}>Set up connections <ArrowRight size={15}/></button></div></div>
    <div className="section-row recommendation-heading"><div><div className="eyebrow">CURATED FOR YOUR STYLE</div><h2 className="section-title">Repertoire to explore</h2></div><button className="plain-link" onClick={()=>setPage('repertoire')}>All openings <ArrowRight size={15}/></button></div><div className="opening-grid">{openings.map((o,i)=><OpeningCard key={o.name} opening={o} index={i}/>)}</div>
    <div className="disclaimer"><CircleHelp size={14}/> Opening statistics and recommendations shown here are sample interface data. Connect and import games to calculate your real insights.</div>
  </>;
}
function Metric({icon:Icon,label,value,detail,trend}) {return <div className="metric-card"><div className="metric-top"><span>{label}</span><Icon size={17}/></div><div className="metric-value">{value}</div><div className="metric-detail">{detail}</div></div>}
function OpeningCard({opening,index}) {return <div className="opening-card"><div className={`opening-art art-${index}`}><span className="opening-code">{opening.code}</span><span className="opening-piece">{index===0?'♞':index===1?'♜':'♕'}</span><span className="art-caption">{opening.side.toUpperCase()} · REPERTOIRE IDEA</span></div><div className="opening-info"><div className="opening-title"><strong>{opening.name}</strong><span className={`tag ${opening.tone}`}>{opening.tag}</span></div><p>{opening.detail}</p><div className="opening-foot"><span>{opening.side} repertoire</span><button className="round-arrow"><ArrowUpRight size={15}/></button></div></div></div>}
function Repertoire() {const [filter,setFilter]=useState('All');return <><PageHeading eyebrow="YOUR OPENING KNOWLEDGE" title="My repertoire" description="A living map of your positions, plans and prepared variations." action="Add opening" onAction={()=>alert('Opening builder will be connected to your repertoire database.')}/><div className="filter-row">{['All','White','Black','Needs review'].map(f=><button className={filter===f?'filter active-filter':'filter'} onClick={()=>setFilter(f)} key={f}>{f}</button>)}<div className="filter-spacer"/><span className="muted-text">3 opening studies · sample content</span></div><div className="repertoire-list">{openings.filter(o=>filter==='All'||filter==='Needs review'||o.side===filter).map((o,i)=><div className="repertoire-row" key={o.name}><div className={`rep-icon rep-${i}`}>{i===0?'♞':i===1?'♜':'♕'}</div><div className="rep-main"><strong>{o.name}</strong><span>{o.code} · {o.detail}</span></div><div className="rep-side">{o.side}</div><div className="rep-stat"><small>YOUR SCORE</small><strong>{o.score}</strong></div><button className="round-arrow"><ArrowUpRight size={16}/></button></div>)}</div><div className="empty-note"><Sparkles size={18}/><div><strong>Your repertoire gets smarter with every game.</strong><span>Imported games will reveal which branches deserve more preparation.</span></div></div></>}
function Analysis({connectedCount,setModal}) {return <><PageHeading eyebrow="LEARN FROM EVERY MOVE" title="Game analysis" description="Find the turning points, recurring patterns and opening decisions that shape your results." action="Connect accounts" onAction={()=>setModal(true)}/><div className="analysis-banner"><div className="analysis-icon"><BrainCircuit size={25}/></div><div><strong>{connectedCount?'Ready for your first import':'Your analysis workspace is waiting'}</strong><span>Link Chess.com or Lichess to build a searchable game history and opening report.</span></div><button className="light-btn" onClick={()=>setModal(true)}>Connect now <ArrowRight size={15}/></button></div><div className="analysis-grid"><div className="panel"><div className="eyebrow">ANALYSIS PIPELINE</div><h3>From game to insight</h3>{['Import your PGNs and game metadata','Classify opening variations and positions','Analyse critical moves with Stockfish','Group recurring errors into training themes','Generate repertoire suggestions'].map((s,i)=><div className="pipeline-row" key={s}><span>{String(i+1).padStart(2,'0')}</span><p>{s}</p><Check size={15}/></div>)}</div><div className="panel"><div className="eyebrow">WHAT YOUR COACH WILL TRACK</div><h3>Advanced performance signals</h3><div className="signal"><Target/><div><strong>Opening novelty & preparation</strong><span>Where your preparation ends and independent decisions begin.</span></div></div><div className="signal"><TrendingUp/><div><strong>Evaluation trends</strong><span>How positions change across critical decisions.</span></div></div><div className="signal"><BrainCircuit/><div><strong>Recurring tactical patterns</strong><span>Missed resources, tactical oversights and defensive opportunities.</span></div></div></div></div></>}
function ChessBoard({fen=puzzleFen,interactive=false,onMove}) {const game=useMemo(()=>{try{return new Chess(fen)}catch{return new Chess()}},[fen]);const board=game.board();const [selected,setSelected]=useState(null);const files='abcdefgh';return <div className="chess-board">{board.map((row,r)=>row.map((piece,c)=>{const square=files[c]+(8-r);const light=(r+c)%2===0;const selectedHere=selected===square;return <button key={square} className={`square ${light?'light-square':'dark-square'} ${selectedHere?'selected-square':''}`} onClick={()=>{if(!interactive)return;if(selected){const g=new Chess(fen);try{const m=g.move({from:selected,to:square,promotion:'q'});if(m)onMove?.(m.san);else setSelected(piece?square:null);}catch{setSelected(piece?square:null);} }else if(piece)setSelected(square);}}>{piece&&<span className={`piece ${piece.color==='w'?'white-piece':'black-piece'}`}>{({k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'})[piece.type]}</span>}{c===0&&<small className="rank-label">{8-r}</small>}{r===7&&<small className="file-label">{files[c]}</small>}</button>}))}</div>}
function Puzzles({choice,setChoice,done,setDone}) {const options=['9.Ng5!','9.dxc5','9.Ne5'];return <><PageHeading eyebrow="CALCULATE WITH PRECISION" title="Puzzle trainer" description="A tactical position to sharpen your candidate-move process."/><div className="puzzle-layout"><div className="panel puzzle-board-panel"><div className="puzzle-top"><span className="tag gold">ADVANCED · 2450</span><span className="muted-text"><Clock3 size={14}/> 00:00</span></div><ChessBoard/><div className="board-coordinates"><span>White to move</span><span>Find the best continuation</span></div></div><div className="panel puzzle-side"><div className="eyebrow">POSITION 01 / 12</div><h3>Find the forcing move</h3><p>Black's king is safe for now, but the centre is under tension. Calculate forcing candidate moves before committing.</p><div className="candidate-label">CHOOSE YOUR MOVE</div>{options.map(o=><button key={o} className={`candidate ${choice===o?'candidate-selected':''}`} onClick={()=>{setChoice(o);setDone(o==='9.Ng5!');}}><span>{o}</span><span className="candidate-radio">{choice===o&&<span/>}</span></button>)}{choice&&<div className={`answer-feedback ${done?'correct':'incorrect'}`}>{done?<><Check size={17}/><div><strong>Excellent. Correct candidate.</strong><span>Ng5 creates immediate kingside pressure and forces Black to solve concrete threats.</span></div></>:<><CircleHelp size={17}/><div><strong>Not quite. Recalculate.</strong><span>Look for the move that creates the most immediate threats.</span></div></>}</div>}<button className="primary-btn full-btn" onClick={()=>{setChoice('');setDone(false);}}>Next position <ArrowRight size={16}/></button><div className="puzzle-meta"><span><Flame size={14}/> Rating 2450</span><span><Zap size={14}/> Calculation</span></div></div></div><div className="disclaimer">Demonstration puzzle interaction. The sample position and answer require validation against a curated puzzle source before production use.</div></>}
function Drills() {const [done,setDone]=useState([]);return <><PageHeading eyebrow="SPACED REPETITION · ADAPTIVE TRAINING" title="Opening drills" description="Revisit critical positions until the right decisions become second nature."/><div className="drill-summary"><div><div className="eyebrow">YOUR QUEUE</div><strong>{3-done.length} <small>of 3 drills remaining</small></strong></div><div className="progress-track"><span style={{width:(done.length/3*100)+'%'}}/></div><span className="muted-text">{Math.round(done.length/3*100)}% complete</span></div><div className="drill-list">{tasks.map((t,i)=><div className={`drill-row ${done.includes(i)?'drill-complete':''}`} key={t.title}><div className="drill-number">{done.includes(i)?<Check size={17}/>:String(i+1).padStart(2,'0')}</div><div className="drill-copy"><span className="eyebrow">{t.kind.toUpperCase()}</span><strong>{t.title}</strong><small>{t.subtitle}</small></div><span className="drill-duration"><Clock3 size={14}/>{t.time}</span><button className={done.includes(i)?'completed-btn':'outline-btn'} onClick={()=>setDone(v=>v.includes(i)?v.filter(x=>x!==i):[...v,i])}>{done.includes(i)?'Completed':'Start drill'} {done.includes(i)?<Check size={14}/>:<ArrowRight size={14}/>}</button></div>)}</div><div className="empty-note"><BrainCircuit size={19}/><div><strong>Adaptive difficulty</strong><span>In the connected version, incorrect answers return sooner; mastered positions return at longer intervals.</span></div></div></>}
function Progress({period,setPeriod}) {return <><PageHeading eyebrow="CONSISTENCY CREATES STRENGTH" title="Your progress" description="Measure the quality of your decisions, not just the hours you put in."/><div className="section-row"><div><h2 className="section-title">Training activity</h2><span className="muted-text">Your imported history will populate these insights.</span></div><select className="period-select" value={period} onChange={e=>setPeriod(e.target.value)}><option>7 days</option><option>30 days</option><option>90 days</option></select></div><div className="metric-grid"><Metric icon={CalendarDays} label="Sessions completed" value="0" detail="Start your first session"/><Metric icon={Clock3} label="Time invested" value="0h" detail="Training time"/><Metric icon={Target} label="Drill accuracy" value="—" detail="Awaiting attempts"/><Metric icon={Trophy} label="Mastered positions" value="0" detail="Keep building"/></div><div className="panel progress-empty"><div className="progress-emblem"><BarChart3 size={28}/></div><h3>Your improvement story starts here.</h3><p>Connect your chess accounts and complete a few training sessions. GM Lines will chart opening accuracy, tactical themes and the positions you have mastered.</p></div></>}
createRoot(document.getElementById('root')).render(<App/>);