import React, { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import {
  LayoutDashboard,
  FileUp,
  FileText,
  ShieldAlert,
  Calculator,
  History,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronRight,
  Search,
  Download,
  ShieldCheck,
  ExternalLink,
  Info,
  AlertOctagon,
  CheckCheck,
  PenSquare,
  ChevronDown,
  ChevronUp,
  Lock,
  Zap,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  SAMPLE_CLIENTS, STRATEGIC_METRICS, POLICY_LIBRARY, ClientData,
  EntityConflict, AnalystDisposition, MODEL_TIER_METADATA
} from './constants';
import { generateCreditMemoNarrative, extractClientDataFromFiles, generateOverrideRationale, CreditMemoSection, MemoResponse, ExtractionResult } from './services/geminiService';
import { generateMemoAgentic, resolveConflictAndResume, type AgentStatus } from './services/agenticService';

// --- Components ---

const SidebarItem = ({ icon: Icon, label, active, onClick }: { icon: any, label: string, active: boolean, onClick: () => void }) => (
  <div
    className={`sidebar-item ${active ? 'active' : ''}`}
    onClick={onClick}
  >
    <Icon size={20} />
    <span className="hidden md:inline">{label}</span>
  </div>
);

const StatusBadge = ({ status }: { status: 'Red' | 'Amber' | 'Green' }) => {
  const config = {
    Red: { icon: XCircle, class: 'status-red' },
    Amber: { icon: AlertTriangle, class: 'status-amber' },
    Green: { icon: CheckCircle2, class: 'status-green' }
  };
  const { icon: Icon, class: className } = config[status];
  return (
    <span className={`status-pill flex items-center gap-1 ${className}`}>
      <Icon size={12} />
      {status}
    </span>
  );
};

// --- Screens ---

const Dashboard = () => (
  <div className="space-y-8">
    <header className="flex justify-between items-end">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-lbg-green">LBG 2026 Strategic Dashboard</h1>
        <p className="text-gray-500 mt-1">Real-time progress toward productivity and cost:income targets.</p>
      </div>
      <div className="bg-white px-4 py-2 rounded-lg border border-gray-200 flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-xs font-bold text-gray-600 uppercase tracking-widest">Live System Status</span>
      </div>
    </header>

    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      {STRATEGIC_METRICS.map((metric, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.1 }}
          className="lbg-card p-6"
        >
          <div className="flex justify-between items-start mb-4">
            <div className="p-2 bg-lbg-green/10 rounded-lg text-lbg-green">
              {metric.icon === 'Zap' && <Zap size={20} />}
              {metric.icon === 'TrendingUp' && <TrendingUp size={20} />}
              {metric.icon === 'RefreshCw' && <RefreshCw size={20} />}
              {metric.icon === 'ShieldCheck' && <ShieldCheck size={20} />}
            </div>
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Target: {metric.target}</span>
          </div>
          <h3 className="text-sm font-medium text-gray-600">{metric.label}</h3>
          <p className="text-3xl font-bold text-lbg-green mt-1">{metric.value}</p>
          <div className="mt-4 h-1 w-full bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-lbg-green" style={{ width: '85%' }} />
          </div>
        </motion.div>
      ))}
    </div>



    {/* Recent Activity Table */}
    <div className="lbg-card overflow-hidden">
      <div className="p-6 border-b border-gray-100 flex justify-between items-center">
        <h3 className="text-lg font-bold">Recent Agentic Ingestions</h3>
        <button className="text-xs font-bold text-lbg-green hover:underline">View All Pipeline</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Client / Entity</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Sector</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Assurance Level</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Time Saved</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {[
              { client: "UK Logistics Ltd", sector: "Transport", conf: "97%", time: "4.2 Hours", status: "Agentic Draft Ready", color: "text-emerald-600 bg-emerald-50" },
              { client: "GreenBuild Solutions", sector: "Infrastructure", conf: "88%", time: "3.8 Hours", status: "Risk Override Logged", color: "text-amber-600 bg-amber-50" },
              { client: "TechScale UK", sector: "TMT", conf: "99%", time: "5.1 Hours", status: "Committee Approved", color: "text-gray-600 bg-gray-100" },
              { client: "Northern Retail Group", sector: "Retail", conf: "0%", time: "-", status: "Entity Conflict Halted", color: "text-red-700 bg-red-50" },
            ].map((row, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4 font-bold text-sm text-gray-800">{row.client}</td>
                <td className="px-6 py-4 text-sm text-gray-500">{row.sector}</td>
                <td className="px-6 py-4">
                  <span className={`text-xs font-bold px-2 py-1 rounded ${row.conf === '0%' ? 'text-red-600 bg-red-50' : 'text-emerald-600 bg-emerald-50'}`}>{row.conf} Grounded</span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-500 flex items-center gap-1"><Clock size={12} className="text-gray-400" /> {row.time}</td>
                <td className="px-6 py-4">
                  <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded ${row.color}`}>{row.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </div>
);

const IngestionCockpit = ({ onIngest }: { onIngest: (result: ExtractionResult, files: File[]) => void }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleRealUpload = async (files: File[]) => {
    if (!files.length) return;
    setUploading(true);
    setUploadError('');
    setProgress(10);
    setSelectedFiles(files.map(f => f.name));
    const label = files.length === 1 ? `"${files[0].name}"` : `${files.length} files`;
    setStatusMsg(`Reading ${label}...`);

    let p = 10;
    const ticker = setInterval(() => {
      p = Math.min(p + 3, 85);
      setProgress(p);
    }, 300);

    try {
      setStatusMsg(`Extracting financial data from ${label}...`);
      const result = await extractClientDataFromFiles(files);
      clearInterval(ticker);
      setProgress(100);
      setStatusMsg('Extraction complete. Launching Agentic Workspace...');
      setTimeout(() => {
        setUploading(false);
        setProgress(0);
        setSelectedFiles([]);
        onIngest(result, files);
      }, 600);
    } catch (err: any) {
      clearInterval(ticker);
      setUploading(false);
      setProgress(0);
      setSelectedFiles([]);
      setUploadError(`Upload failed: ${err?.message || 'Unknown error'}. Please try again.`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <header>
        <h2 className="text-2xl font-bold text-lbg-green">Evidence & Ingestion Cockpit</h2>
        <p className="text-gray-500">Drag-and-drop client packs for autonomous indexing and provenance mapping.</p>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.xlsx,.txt,.csv"
        multiple
        className="hidden"
        onChange={(e) => { if (e.target.files) handleRealUpload(Array.from(e.target.files)); }}
      />

      <div
        className={`lbg-card p-12 border-2 border-dashed transition-all flex flex-col items-center justify-center text-center ${isDragging ? 'border-lbg-green bg-lbg-green/5' : 'border-gray-300'}`}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => { e.preventDefault(); setIsDragging(false); handleRealUpload(Array.from(e.dataTransfer.files)); }}
      >
        {uploading ? (
          <div className="w-full max-w-md space-y-4">
            <div className="flex justify-between text-sm font-bold text-lbg-green">
              <span>Ingestor Agent Active...</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
              <motion.div className="h-full bg-lbg-green" initial={{ width: 0 }} animate={{ width: `${progress}%` }} transition={{ duration: 0.3 }} />
            </div>
            <p className="text-xs text-gray-400 italic">{statusMsg}</p>
            {selectedFiles.length > 0 && (
              <div className="mt-2 w-full text-left space-y-1">
                {selectedFiles.map((name, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-gray-500">
                    <FileText size={12} className="text-lbg-green shrink-0" />
                    <span className="truncate">{name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="w-16 h-16 bg-lbg-green/10 rounded-full flex items-center justify-center text-lbg-green mb-4">
              <FileUp size={32} />
            </div>
            <h3 className="text-lg font-bold">Drop Client Pack Here</h3>
            <p className="text-sm text-gray-500 mt-2 max-w-xs">Upload Financials, KYC, and Sector Research. Supports PDF, XLSX, DOCX, and TXT. <span className="font-semibold text-lbg-green">Multiple files allowed.</span></p>
            {uploadError && <p className="mt-3 text-xs text-red-600 font-medium max-w-sm">{uploadError}</p>}
            <button onClick={() => fileInputRef.current?.click()} className="mt-6 px-6 py-2 bg-lbg-green text-white font-bold rounded-lg text-sm hover:bg-lbg-green/90 transition-all">
              Browse & Upload Files
            </button>
          </>
        )}
      </div>

      <div className="space-y-4">
        <h4 className="text-sm font-bold text-gray-400 uppercase tracking-widest">Recent Synthetic Ingestions</h4>
        <div className="grid grid-cols-1 gap-4">
          {SAMPLE_CLIENTS.map((client, i) => (
            <div key={i} className="lbg-card p-4 flex items-center justify-between hover:border-lbg-green transition-colors cursor-pointer group" onClick={() => onIngest({ clientData: client, fileParts: [] }, [])}>
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center text-gray-400 group-hover:bg-lbg-green/10 group-hover:text-lbg-green">
                  <FileText size={20} />
                </div>
                <div>
                  <h5 className="font-bold text-sm">{client.name}</h5>
                  <p className="text-xs text-gray-500">{client.sector} • £{client.rev}m Revenue</p>
                </div>
              </div>
              <div className="flex items-center gap-6">
                <div className="text-right">
                  <p className="text-[10px] font-bold text-gray-400 uppercase">Data Provenance</p>
                  <div className="flex gap-1 mt-1">{[1, 2, 3, 4].map(b => <div key={b} className="w-3 h-1 bg-emerald-500 rounded-full" />)}</div>
                </div>
                <StatusBadge status={client.riskFlag} />
                <ChevronRight size={16} className="text-gray-300" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// --- Entity Conflict Banner ---
const EntityConflictBanner = ({ conflicts, onResolve, onResume, isResuming }: { conflicts: EntityConflict[], onResolve: (i: number, master: string) => void, onResume: () => void, isResuming: boolean }) => {
  const unresolved = conflicts.filter(c => !c.resolved);
  if (conflicts.length === 0) return null;

  const isAllResolved = unresolved.length === 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`lbg-card mb-8 overflow-hidden border-2 ${isAllResolved ? 'border-emerald-500 bg-emerald-50/50' : 'border-red-500 bg-red-50/50'}`}
    >
      <div className={`px-6 py-4 flex items-center justify-between ${isAllResolved ? 'bg-emerald-500/10' : 'bg-red-500/10'}`}>
        <div className="flex items-center gap-4">
          <div className={`p-2 rounded-lg ${isAllResolved ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}>
            {isAllResolved ? <CheckCheck size={20} /> : <AlertOctagon size={20} />}
          </div>
          <div>
            <h3 className={`text-sm font-bold uppercase tracking-widest ${isAllResolved ? 'text-emerald-700' : 'text-red-700'}`}>
              {isAllResolved ? 'All Data Conflicts Resolved' : `Entity Conflict Detected — ${unresolved.length} Unresolved`}
            </h3>
            <p className={`text-xs ${isAllResolved ? 'text-emerald-600' : 'text-red-600'}`}>
              {isAllResolved ? 'Resolution log verified. You can now resume the autonomous drafting agent.' : 'Conflict resolution gating active: manual intervention required to secure data provenance.'}
            </p>
          </div>
        </div>
        {isAllResolved && (
          <button
            onClick={onResume}
            disabled={isResuming}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-bold hover:bg-emerald-700 transition-all shadow-lg active:scale-95 disabled:opacity-50"
          >
            {isResuming ? <RefreshCw size={16} className="animate-spin" /> : <Zap size={16} />}
            Resume Agentic Generation
          </button>
        )}
      </div>

      {/* Conflict List */}
      <div className="space-y-3">
        {conflicts.map((conflict, i) => (
          <div key={i} className={`rounded-xl border p-4 transition-colors ${conflict.resolved ? 'bg-white border-emerald-200 shadow-sm' : 'bg-white border-red-200 shadow-sm'}`}>
            {conflict.resolved ? (
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                  <CheckCheck size={16} />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Governed Decision Logged</p>
                  <p className="text-sm font-bold text-emerald-700">Pipeline updated with Source of Truth: {(conflict as any).source_of_truth}</p>
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-start gap-4">
                <div className="flex-1">
                  <p className="text-xs font-bold text-red-600 mb-1">
                    [{conflict.files.join(' vs ')}]
                  </p>
                  <p className="text-sm text-gray-800 font-medium">{conflict.mismatch_detail}</p>
                </div>
                <div className="shrink-0 w-64">
                  <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Source of Truth Selection</label>
                  <select
                    className="w-full text-xs border border-gray-300 rounded px-2 py-2 bg-gray-50 font-bold text-gray-700 focus:outline-none focus:border-lbg-green focus:ring-1 focus:ring-lbg-green"
                    defaultValue=""
                    onChange={(e) => { if (e.target.value) onResolve(i, e.target.value); }}
                  >
                    <option value="" disabled>Select Resolution...</option>
                    {conflict.files.map((f, fi) => (
                      <option key={fi} value={f}>Accept {f} Value</option>
                    ))}
                    <option value="Manual">Require Manual Entry</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
};

// --- Shadow Risk Officer Panel (per section) ---
const ShadowRiskOfficerPanel = ({
  section,
  disposition,
  onDispose
}: {
  section: CreditMemoSection;
  disposition?: AnalystDisposition;
  onDispose: (d: AnalystDisposition) => void;
}) => {
  const [showOverride, setShowOverride] = useState(false);
  const [rationale, setRationale] = useState('');
  const [keywords, setKeywords] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  if (!section.adversarial_critique) return null;
  const { weak_point, suggested_strengthening } = section.adversarial_critique;

  if (disposition?.action === 'accepted') {
    return (
      <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-100 rounded-lg">
        <CheckCheck size={12} className="text-emerald-600" />
        <span className="text-[10px] font-bold text-emerald-700 uppercase">AI Assessment Accepted — {disposition.timestamp}</span>
      </div>
    );
  }

  if (disposition?.action === 'overridden') {
    return (
      <div className="mt-3 px-3 py-2 bg-blue-50 border border-blue-100 rounded-lg">
        <div className="flex items-center gap-2 mb-1">
          <PenSquare size={12} className="text-blue-600" />
          <span className="text-[10px] font-bold text-blue-700 uppercase">Analyst Override Logged</span>
        </div>
        <p className="text-[10px] text-gray-600 italic">"{disposition.rationale}" — {disposition.analyst_id}, {disposition.timestamp}</p>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <ShieldAlert size={14} className="text-amber-600 shrink-0" />
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-widest">[WEAK_MITIGANT] — Shadow Risk Officer</span>
        </div>
      </div>
      <p className="text-xs text-red-700 font-medium mb-2">⚠ {weak_point}</p>
      <p className="text-xs text-gray-600 mb-3">
        <span className="font-bold text-amber-700">Suggested RM Query: </span>
        {suggested_strengthening}
      </p>

      {!showOverride ? (
        <div className="flex gap-2">
          <button
            onClick={() => onDispose({ action: 'accepted', analyst_id: 'John', timestamp: new Date().toISOString().slice(0, 16).replace('T', ' ') })}
            className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-bold rounded hover:bg-emerald-700 transition-all"
          >
            <CheckCircle2 size={10} /> Accept Assessment
          </button>
          <button
            onClick={() => setShowOverride(true)}
            className="flex items-center gap-1 px-3 py-1.5 bg-white border border-amber-300 text-amber-700 text-[10px] font-bold rounded hover:bg-amber-50 transition-all"
          >
            <PenSquare size={10} /> Override with Rationale
          </button>
        </div>
      ) : (
        <div className="space-y-3 pt-3 border-t border-amber-200/50">
          <div className="bg-white p-3 rounded border border-amber-200 shadow-sm">
            <label className="text-[10px] font-bold text-amber-700 uppercase mb-1 block">AI Rationale Generator (Quick-Click)</label>
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={keywords}
                onChange={e => setKeywords(e.target.value)}
                placeholder="Keywords (e.g. 'Strong Parent Guarantee', 'Temporary fuel spike')"
                className="flex-1 text-xs border border-gray-200 rounded px-2 py-1.5 focus:outline-none focus:border-amber-400"
              />
              <button
                disabled={!keywords.trim() || isGenerating}
                onClick={async () => {
                  setIsGenerating(true);
                  const generated = await generateOverrideRationale(weak_point, keywords);
                  setRationale(generated);
                  setIsGenerating(false);
                }}
                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-700 text-[10px] font-bold rounded border border-indigo-200 hover:bg-indigo-100 transition-all disabled:opacity-50"
              >
                {isGenerating ? <RefreshCw size={10} className="animate-spin" /> : <Zap size={10} />} Generate
              </button>
            </div>

            <textarea
              value={rationale}
              onChange={e => setRationale(e.target.value)}
              placeholder="Generated formal rationale will appear here. Edit before submitting..."
              className="w-full text-xs border border-amber-200 rounded p-2 h-20 resize-none focus:outline-none focus:border-lbg-green"
            />
          </div>

          <div className="flex gap-2">
            <button
              disabled={!rationale.trim()}
              onClick={() => onDispose({ action: 'overridden', rationale, analyst_id: 'John', timestamp: new Date().toISOString().slice(0, 16).replace('T', ' ') })}
              className="px-3 py-1.5 bg-lbg-green text-white text-[10px] font-bold rounded hover:bg-lbg-green/90 transition-all disabled:opacity-40"
            >
              Log Formal Override
            </button>
            <button onClick={() => setShowOverride(false)} className="px-3 py-1.5 border border-gray-200 text-gray-600 text-[10px] font-bold rounded hover:bg-gray-50">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const DraftWorkspace = ({
  client,
  fileParts,
  onApprove,
  memoResponse,
  loading,
  conflicts,
  onResolveConflict,
  onRefresh,
  onResumeConflict,
  agentStatus
}: {
  client: ClientData,
  fileParts: any[],
  onApprove: () => void,
  memoResponse: MemoResponse,
  loading: boolean,
  conflicts: EntityConflict[],
  onResolveConflict: (i: number, master: string) => void,
  onRefresh: () => void,
  onResumeConflict: () => void,
  agentStatus: AgentStatus | null
}) => {
  const [activePolicy, setActivePolicy] = useState(POLICY_LIBRARY[0]);
  const [dispositions, setDispositions] = useState<Record<number, AnalystDisposition>>({});

  const handleExport = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 15;
    const maxLineWidth = pageWidth - margin * 2;
    let y = 20;

    // Helper: Add text and handle new pages
    const checkPageBreak = (heightNeeded: number) => {
      if (y + heightNeeded > doc.internal.pageSize.getHeight() - 15) {
        doc.addPage();
        y = 20;
      }
    };

    // --- Header ---
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("LBG COMMERCIAL LENDING MEMO", margin, y);
    y += 10;

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text(`Client: ${client.name}`, margin, y);
    y += 6;
    doc.text(`Date: ${new Date().toISOString().split('T')[0]}`, margin, y);
    y += 15;

    // --- Narrative Sections ---
    memoResponse.sections.forEach(section => {
      checkPageBreak(20);
      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.text(section.title.toUpperCase(), margin, y);
      y += 8;

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");

      const lines = doc.splitTextToSize(section.content, maxLineWidth);
      lines.forEach((line: string) => {
        checkPageBreak(6);
        doc.text(line, margin, y);
        y += 6;
      });
      y += 8; // Extra padding between sections
    });

    // --- Audit Metadata ---
    checkPageBreak(30);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("SS1/23 ASSURANCE METADATA", margin, y);
    y += 8;

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Model Tier: ${MODEL_TIER_METADATA.tier}`, margin, y);
    y += 6;
    doc.text(`Last Validation: ${MODEL_TIER_METADATA.lastValidation}`, margin, y);
    y += 6;
    doc.text(`Intended Use: ${MODEL_TIER_METADATA.intendedUse}`, margin, y);

    // Trigger download
    doc.save(`LBG_Memo_${client.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);

    // Move to the next step
    onApprove();
  };

  // Average grounding confidence across all sections
  const avgConfidence = memoResponse.sections.length > 0
    ? Math.round(
      (memoResponse.sections
        .map(s => s.ss1_23_metadata?.grounding_confidence ?? 0)
        .reduce((a, b) => a + b, 0) / memoResponse.sections.length) * 100
    )
    : 0;

  const firstReasoningSteps = memoResponse.sections[0]?.ss1_23_metadata?.reasoning_steps || [];

  return (
    <div className="min-h-full flex flex-col gap-4">
      <header className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-lbg-green">Agentic Draft Workspace: {client.name}</h2>
          <p className="text-gray-500 text-sm">Drafting against LBG Standard Template v4.2 — 1st Line Challenger Mode</p>
        </div>
        <div className="flex gap-3">
          <button className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-bold hover:bg-gray-50 transition-all flex items-center gap-2">
            <Lock size={16} />Risk Officer Approval
          </button>
          <button onClick={handleExport} className="px-4 py-2 bg-lbg-green text-white rounded-lg text-sm font-bold hover:bg-lbg-green/90 transition-all flex items-center gap-2">
            <Download size={16} />Export Audit-Ready Memo
          </button>
        </div>
      </header>

      {/* Live Agent Status Banner */}
      {agentStatus && loading && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-lbg-green/5 border border-lbg-green/20 rounded-xl">
          <div className="w-2 h-2 rounded-full bg-lbg-green animate-pulse shrink-0" />
          <span className="text-[11px] font-bold text-lbg-green uppercase tracking-widest">Agent Running</span>
          <span className="text-xs text-gray-600 flex-1 truncate">{agentStatus.message}</span>
        </div>
      )}

      {/* Global Entity Conflict Banner */}
      {!loading && (
        <EntityConflictBanner
          conflicts={conflicts}
          onResolve={onResolveConflict}
          onResume={onResumeConflict}
          isResuming={loading}
        />
      )}

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Panel: Policy & Sources */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="lbg-card flex flex-col">
            <div className="p-4 border-bottom bg-gray-50 flex justify-between items-center">
              <h3 className="text-xs font-bold uppercase tracking-widest text-gray-500">LBG Credit Policy Library</h3>
              <Search size={14} className="text-gray-400" />
            </div>
            <div className="p-4 space-y-4">
              {POLICY_LIBRARY.map(policy => {
                const isActive = activePolicy.id === policy.id;
                return (
                  <div
                    key={policy.id}
                    className={`p-3 rounded-lg border cursor-pointer transition-all ${isActive ? 'border-lbg-green bg-lbg-green/5' : 'border-gray-100 hover:border-gray-300'}`}
                    onClick={() => setActivePolicy(isActive ? { id: '', title: '', content: '' } : policy)}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="text-[10px] font-bold text-lbg-green">{policy.id}</span>
                      <div className="flex gap-2 text-gray-400">
                        <ExternalLink size={12} />
                        {isActive ? <ChevronUp size={12} className="text-lbg-green" /> : <ChevronDown size={12} />}
                      </div>
                    </div>
                    <h4 className="text-sm font-bold mb-1">{policy.title}</h4>
                    <p className={`text-xs text-gray-500 transition-all duration-300 ${isActive ? '' : 'line-clamp-2'}`}>
                      {policy.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lbg-card h-48 p-4 bg-lbg-amber/10 border-lbg-amber/20">
            <h3 className="text-xs font-bold uppercase tracking-widest text-lbg-amber mb-2 flex items-center gap-2">
              <ShieldAlert size={14} />
              Policy Challenger Panel
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Sector Risk Appetite</span>
                <StatusBadge status={client.riskFlag} />
              </div>
              <p className="text-xs text-gray-600 leading-relaxed italic">"{client.riskReason}"</p>
              <button className="w-full py-2 bg-white border border-lbg-amber/30 text-lbg-amber text-[10px] font-bold uppercase rounded hover:bg-lbg-amber/5 transition-all">
                Verify Policy Alignment
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel: AI Draft */}
        <div className="lg:col-span-8 lbg-card flex flex-col bg-white">
          <div className="p-4 border-bottom bg-gray-50 flex justify-between items-center">
            <div className="flex items-center gap-4">
              <h3 className="text-xs font-bold uppercase tracking-widest text-gray-500">AI-Generated Memo Narrative</h3>
              {/* Agent Mode Indicator */}
              <div className={`flex items-center gap-2 px-2 py-0.5 rounded-full ${agentStatus?.node === 'fallback' ? 'bg-amber-50 text-amber-600 border border-amber-200' : 'bg-lbg-green/5 text-lbg-green border border-lbg-green/10'}`}>
                <div className={`w-1.5 h-1.5 rounded-full ${agentStatus?.node === 'fallback' ? 'bg-amber-400' : 'bg-lbg-green animate-pulse'}`} />
                <span className="text-[9px] font-bold uppercase tracking-tight">{agentStatus?.node === 'fallback' ? 'Mode: Direct AI' : `Mode: Agent Swarm (${agentStatus?.node || 'Idle'})`}</span>
              </div>

              {!loading && avgConfidence > 0 && (
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${avgConfidence >= 80 ? 'bg-emerald-500' : avgConfidence >= 60 ? 'bg-amber-500' : 'bg-red-500'}`} />
                  <span className={`text-[10px] font-bold uppercase ${avgConfidence >= 80 ? 'text-emerald-600' : avgConfidence >= 60 ? 'text-amber-600' : 'text-red-600'}`}>Grounding Conf: {avgConfidence}%</span>
                </div>
              )}
            </div>
            <button onClick={onRefresh} className="p-1 text-gray-400 hover:text-lbg-green transition-colors"><RefreshCw size={14} /></button>
          </div>

          <div className="p-8 space-y-8">
            {loading ? (
              <div className="space-y-6 animate-pulse">
                <div className="h-8 bg-gray-100 rounded w-1/3" />
                <div className="space-y-2">
                  <div className="h-4 bg-gray-100 rounded w-full" />
                  <div className="h-4 bg-gray-100 rounded w-full" />
                  <div className="h-4 bg-gray-100 rounded w-5/6" />
                </div>
                <div className="h-8 bg-gray-100 rounded w-1/4" />
                <div className="space-y-2">
                  <div className="h-4 bg-gray-100 rounded w-full" />
                  <div className="h-4 bg-gray-100 rounded w-4/5" />
                </div>
              </div>
            ) : (
              memoResponse.sections.map((section, i) => (
                <motion.section
                  key={i}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.1 }}
                  className="relative group"
                >
                  <h4 className="text-lg font-bold text-lbg-green mb-3">{section.title}</h4>
                  <div className="text-sm text-gray-700 leading-relaxed space-y-4">
                    {section.content.split('\n').map((p, j) => (
                      <p key={j} className="relative">
                        {p}
                      </p>
                    ))}
                  </div>

                  {section.missingDocs && section.missingDocs.length > 0 && (
                    <div className="mt-4 p-4 bg-red-50 border border-red-100 rounded-lg">
                      <h5 className="text-[10px] font-bold text-red-700 uppercase mb-2 flex items-center gap-2">
                        <AlertTriangle size={12} />Insufficient Context – Manual Evidence Required
                      </h5>
                      <ul className="space-y-1">
                        {section.missingDocs.map((doc, k) => (
                          <li key={k} className="text-xs text-red-600 flex items-center gap-2">
                            <div className="w-1 h-1 bg-red-400 rounded-full" />{doc}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Restored Inlined Shadow Risk Officer Panel */}
                  {section.adversarial_critique && (
                    <div className="mt-6 mb-6">
                      <ShadowRiskOfficerPanel
                        section={section}
                        disposition={dispositions[i]}
                        onDispose={(d) => setDispositions(prev => ({ ...prev, [i]: d }))}
                      />
                    </div>
                  )}

                  {/* Source Citations Footer */}
                  <div className="mt-4 pt-4 border-t border-gray-50 opacity-60 hover:opacity-100 transition-opacity">
                    <h5 className="text-[10px] font-bold text-gray-400 uppercase mb-2">Verified Sources</h5>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {section.citations.map((cite, k) => (
                        <div key={k} className="text-[10px] text-gray-500 flex items-center gap-2">
                          <div className="w-3 h-3 flex items-center justify-center bg-lbg-green/10 text-lbg-green font-bold rounded-[2px]">{k + 1}</div>
                          <span className="truncate max-w-[150px]">{cite.source} (p.{cite.page})</span>
                          <ExternalLink size={8} />
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.section>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Upgraded Audit Sidecar (floating) */}
      < div className="fixed bottom-8 right-8" >
        <div className="group relative">
          <button className="w-12 h-12 bg-lbg-green text-white rounded-full shadow-xl flex items-center justify-center hover:scale-110 transition-transform">
            <Info size={20} />
          </button>
          <div className="absolute bottom-full right-0 mb-4 w-96 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-all translate-y-2 group-hover:translate-y-0">
            <div className="lbg-card p-5 bg-white text-gray-800 border border-gray-200 shadow-2xl space-y-4">

              {/* System Compliance */}
              <div>
                <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-500 mb-3">System Compliance Status</h4>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-medium text-gray-600">PRA SS1/23 Compliance</span>
                    <span className="text-[10px] font-bold text-emerald-600">100%</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-medium text-gray-600">Data Retention Policy</span>
                    <span className="text-[10px] font-bold text-emerald-600">{MODEL_TIER_METADATA.retentionPolicy}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-medium text-gray-600">VPC Environment</span>
                    <span className="text-[10px] font-bold text-emerald-600">LBG-SECURE-01</span>
                  </div>
                </div>
              </div>

              {/* Grounding Confidence */}
              {avgConfidence > 0 && (
                <div className="border-t border-gray-100 pt-3">
                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-500 mb-2">Grounding Confidence</h4>
                  <div className="flex justify-between text-[10px] mb-1">
                    <span className="text-gray-500">Avg. across all sections</span>
                    <span className="font-bold text-emerald-600">{avgConfidence}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${avgConfidence}%` }} />
                  </div>
                </div>
              )}

              {/* Reasoning Steps */}
              {firstReasoningSteps.length > 0 && (
                <div className="border-t border-gray-100 pt-3">
                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-500 mb-2">Reasoning Trace</h4>
                  <ol className="space-y-1">
                    {firstReasoningSteps.slice(0, 4).map((step, i) => (
                      <li key={i} className="text-[9px] text-gray-600 flex gap-1.5">
                        <span className="font-bold text-emerald-600 shrink-0">{i + 1}.</span>
                        <span>{step.replace(/^\d+[\.\)]?\s*/, '')}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Model Tiering Block */}
              <div className="border-t border-gray-100 pt-3">
                <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-500 mb-2">Model Tiering (SS1/23)</h4>
                <div className="space-y-1.5">
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-[9px] text-gray-500 shrink-0">Model Tier</span>
                    <span className="text-[9px] font-bold text-amber-600 text-right">{MODEL_TIER_METADATA.tier}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[9px] text-gray-500 shrink-0">Last Validation</span>
                    <span className="text-[9px] font-bold text-emerald-600">{MODEL_TIER_METADATA.lastValidation}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[9px] text-gray-500 shrink-0">Reg. Reference</span>
                    <span className="text-[9px] font-bold text-gray-700 text-right">{MODEL_TIER_METADATA.regulatoryRef}</span>
                  </div>
                  <p className="text-[9px] text-gray-400 leading-tight pt-1 border-t border-gray-100">{MODEL_TIER_METADATA.intendedUse}</p>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div >
    </div >
  );
};

const CovenantTracker = ({ client }: { client: ClientData }) => {
  const [isStressed, setIsStressed] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);

  const handleStressTest = () => {
    setIsCalculating(true);
    setTimeout(() => {
      setIsCalculating(false);
      setIsStressed(true);
    }, 1500);
  };

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-lbg-green">Deterministic Covenant Tracker</h2>
        <p className="text-gray-500">Zero-hallucination financial spreading via deterministic logic engine.</p>
      </header>

      <div className="lbg-card overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Financial Metric</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">FY24 Actual</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">FY25 Forecast</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Policy Threshold</th>
              <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {[
              { label: 'Debt Service Cover (DSCR)', fy24: '1.4x', fy25: `${client.dscr}x`, threshold: '> 1.25x', status: client.dscr >= 1.25 ? 'Green' : 'Red' },
              { label: 'Net Leverage (Debt/EBITDA)', fy24: '2.8x', fy25: '3.1x', threshold: '< 3.5x', status: 'Green' },
              { label: 'Current Ratio (Liquidity)', fy24: '1.2x', fy25: '1.1x', threshold: '> 1.0x', status: 'Amber' },
              { label: 'EBITDA Margin', fy24: '14%', fy25: `${client.ebitda}%`, threshold: '> 10%', status: client.ebitda >= 10 ? 'Green' : 'Red' },
            ].map((row, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4 font-medium text-sm">{row.label}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{row.fy24}</td>
                <td className="px-6 py-4 text-sm font-bold">{row.fy25}</td>
                <td className="px-6 py-4 text-xs text-gray-400 italic">{row.threshold}</td>
                <td className="px-6 py-4"><StatusBadge status={row.status as any} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="lbg-card p-6">
          <h3 className="text-sm font-bold mb-4 flex items-center gap-2">
            <Calculator size={16} className="text-lbg-green" />Deterministic Stress Test
          </h3>
          <div className="space-y-4">
            {isStressed ? (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>Interest Rate Sensitivity (+200bps)</span>
                    <span className="font-bold text-red-600">DSCR → {(client.dscr - 0.35).toFixed(2)}x</span>
                  </div>
                  <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-red-500" style={{ width: '90%' }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>Revenue Haircut (-15%)</span>
                    <span className="font-bold text-amber-600">Leverage → 3.4x</span>
                  </div>
                  <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-500" style={{ width: '70%' }} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-gray-50 border border-gray-100 rounded-lg text-center text-sm text-gray-500">
                Click below to execute deterministic +/- 200bps rate shocks and 15% revenue haircuts against the projected FY25 covenant baseline.
              </div>
            )}
            <button
              disabled={isCalculating || isStressed}
              onClick={handleStressTest}
              className="w-full py-2 bg-lbg-green text-white text-xs font-bold rounded-lg mt-2 flex items-center justify-center gap-2 hover:bg-lbg-green/90 transition-all disabled:opacity-50"
            >
              {isCalculating ? <RefreshCw size={14} className="animate-spin" /> : <Calculator size={14} />}
              {isCalculating ? "Calculating via Deterministic Engine..." : isStressed ? "Stress Test Completed" : "Run Deterministic Stress Test"}
            </button>
          </div>
        </div>
        <div className="lbg-card p-6 bg-gray-50 border-dashed">
          <h3 className="text-sm font-bold mb-2 flex items-center gap-2 text-gray-400">
            <History size={16} />3rd Line Audit Sidecar
          </h3>
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-1 h-full bg-gray-200 rounded-full" />
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase">Reasoning Trace Log</p>
                <p className="text-[11px] text-gray-600 mt-1">Model: Gemini 2.5 Flash (Grounding Engine v2.1)</p>
                <p className="text-[11px] text-gray-600">Timestamp: {new Date().toISOString().slice(0, 16).replace('T', ' ')}</p>
              </div>
            </div>
            <div className="p-2 bg-white rounded border border-gray-200 text-[10px] text-gray-500 italic">
              "Covenant calculations verified against Source: FY25_Forecast.xlsx, Tab: Spreading_v2. No LLM inference used for math."
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'ingestion' | 'draft' | 'covenants'>('dashboard');
  const [selectedClient, setSelectedClient] = useState<ClientData | null>(null);
  const [uploadedFileParts, setUploadedFileParts] = useState<any[]>([]);

  const [memoResponse, setMemoResponse] = useState<MemoResponse>({ sections: [], entity_conflicts: [] });
  const [isMemoLoading, setIsMemoLoading] = useState(false);
  const [conflicts, setConflicts] = useState<EntityConflict[]>([]);
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [agentSessionId, setAgentSessionId] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);

  const triggerMemoGeneration = async (client: ClientData, files: File[], fileParts: any[]) => {
    setIsMemoLoading(true);
    setAgentStatus({ node: 'orchestrator', message: '🚀 Launching LangGraph agent swarm...' });
    await generateMemoAgentic(files, {
      onStatusUpdate: (status) => setAgentStatus(status),
      onConflictDetected: (sessionId, detectedConflicts) => {
        setAgentSessionId(sessionId);
        setConflicts(detectedConflicts);
        setIsMemoLoading(false);
      },
      onComplete: (memo) => {
        setMemoResponse(memo);
        setConflicts(memo.entity_conflicts || []);
        setIsMemoLoading(false);
        setAgentStatus(null);
      },
      onError: (msg) => {
        console.error('[Agentic] Error:', msg);
        setIsMemoLoading(false);
        setAgentStatus({ node: 'error', message: `⚠️ ${msg}` });
      },
    });
  };

  const handleIngest = (result: ExtractionResult, files: File[]) => {
    setSelectedClient(result.clientData);
    setUploadedFileParts(result.fileParts);
    setMemoResponse({ sections: [], entity_conflicts: [] });
    setConflicts([]);
    setAgentStatus(null);
    setAgentSessionId(null);
    const fileList = files || [];
    setUploadedFiles(fileList);
    setActiveTab('draft');
    triggerMemoGeneration(result.clientData, fileList, result.fileParts);
  };

  const handleResolveConflict = (index: number, sourceOfTruth: string) => {
    setConflicts(prev => prev.map((c, i) => i === index
      ? { ...c, resolved: true, source_of_truth: sourceOfTruth }
      : c
    ));
  };

  const handleConflictResume = async () => {
    if (!agentSessionId || !selectedClient || !uploadedFiles.length) return;
    setIsMemoLoading(true);
    await resolveConflictAndResume(agentSessionId, conflicts, {
      onStatusUpdate: (status) => setAgentStatus(status),
      onConflictDetected: () => { },
      onComplete: (memo) => {
        setMemoResponse(memo);
        setConflicts(memo.entity_conflicts || []);
        setIsMemoLoading(false);
        setAgentStatus(null);
        setAgentSessionId(null);
      },
      onError: (msg) => {
        console.error('[Agentic] Resume error:', msg);
        setIsMemoLoading(false);
        setAgentStatus({ node: 'error', message: `⚠️ ${msg}` });
      },
    });
  };

  return (
    <div className="flex h-screen bg-lbg-grey overflow-hidden">
      {/* Sidebar */}
      <aside className="w-20 md:w-64 bg-white border-r border-gray-200 flex flex-col">
        <div className="p-6 flex items-center gap-3">
          <div className="w-10 h-10 bg-lbg-green rounded-lg flex items-center justify-center text-white shrink-0">
            <ShieldCheck size={24} />
          </div>
          <div className="hidden md:block">
            <h1 className="text-sm font-black text-lbg-green leading-tight">LBG CREDIT</h1>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Memo CoPilot</p>
          </div>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-2">
          <SidebarItem icon={LayoutDashboard} label="Strategic Dashboard" active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} />
          <SidebarItem icon={FileUp} label="Ingestion Cockpit" active={activeTab === 'ingestion'} onClick={() => setActiveTab('ingestion')} />
          <SidebarItem icon={FileText} label="Agentic Workspace" active={activeTab === 'draft'} onClick={() => setActiveTab('draft')} />
          <SidebarItem icon={Calculator} label="Covenant Tracker" active={activeTab === 'covenants'} onClick={() => setActiveTab('covenants')} />
        </nav>

        <div className="p-4 border-t border-gray-100">
          <div className="bg-lbg-grey rounded-xl p-4 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-lbg-green flex items-center justify-center text-white text-xs font-bold">J</div>
            <div className="hidden md:block overflow-hidden">
              <p className="text-xs font-bold truncate">John</p>
              <p className="text-[10px] text-gray-500 uppercase font-bold">Credit Analyst</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="h-full"
          >
            {activeTab === 'dashboard' && <Dashboard />}
            {activeTab === 'ingestion' && <IngestionCockpit onIngest={handleIngest} />}
            {activeTab === 'draft' && (
              selectedClient ? (
                <DraftWorkspace
                  client={selectedClient}
                  fileParts={uploadedFileParts}
                  onApprove={() => setActiveTab('covenants')}
                  memoResponse={memoResponse}
                  loading={isMemoLoading}
                  conflicts={conflicts}
                  onResolveConflict={handleResolveConflict}
                  onRefresh={() => triggerMemoGeneration(selectedClient, uploadedFiles, uploadedFileParts)}
                  onResumeConflict={handleConflictResume}
                  agentStatus={agentStatus}
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-8">
                  {/* Global Entity Conflict Banner */}
                  <EntityConflictBanner
                    conflicts={conflicts}
                    onResolve={handleResolveConflict}
                    onResume={handleConflictResume}
                    isResuming={isMemoLoading}
                  />

                  {!conflicts.length && (
                    <div className="flex flex-col items-center justify-center text-center space-y-4">
                      <div className="p-4 bg-gray-100 rounded-full text-gray-400"><FileText size={48} /></div>
                      <h3 className="text-xl font-bold">No Active Draft</h3>
                      <p className="text-gray-500 max-w-sm">Please upload a client pack in the Ingestion Cockpit to start the agentic drafting process.</p>
                      <button onClick={() => setActiveTab('ingestion')} className="px-6 py-2 bg-lbg-green text-white font-bold rounded-lg">Go to Ingestion Cockpit</button>
                    </div>
                  )}
                </div>
              )
            )}
            {activeTab === 'covenants' && (
              selectedClient ? (
                <CovenantTracker client={selectedClient} />
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                  <div className="p-4 bg-gray-100 rounded-full text-gray-400"><Calculator size={48} /></div>
                  <h3 className="text-xl font-bold">No Financial Data</h3>
                  <p className="text-gray-500 max-w-sm">Financial spreading requires an active client ingestion.</p>
                </div>
              )
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
