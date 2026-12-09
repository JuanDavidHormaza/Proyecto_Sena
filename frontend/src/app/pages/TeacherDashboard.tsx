import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate } from "react-router-dom";
import { 
  Search, Eye, MessageSquare, CheckCircle, XCircle,
  Users, BarChart3, TrendingUp, Send, X, Clock,
  Filter,
  Languages,
  LifeBuoy,
  Inbox, Check, CheckCircle2, RefreshCw, UserCheck,
  BookOpen, PenTool, Headphones, Mic
} from "lucide-react";
import { TestResult, User } from "../data/users";
import * as api from "../services/api";
import { UserAccountMenu } from "../components/UserAccountMenu";
import { HeaderActionTools } from "../components/HeaderActionTools";
import { RoleSwitcher } from "../components/RoleSwitcher";
import { useAuth } from "../context/AuthContext";
import { toast } from "../components/Toast";
import { BrandLogo } from "../components/BrandLogo";
import { QuestionAuditCard } from "../components/QuestionAuditCard";

function normalizeText(value?: string | null) {
  return (value || "").trim().toLowerCase();
}

export function TeacherDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"students" | "ficha_requests">("students");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "COMPLETED" | "PENDING">("ALL");
  const [metrics, setMetrics] = useState({
    total_students: 0,
    completed_count: 0,
    pending_count: 0,
    average_score: 0,
  });
  const [results, setResults] = useState<TestResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<TestResult | null>(null);
  const [feedback, setFeedback] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterLevel, setFilterLevel] = useState("all");
  const [selectedFicha, setSelectedFicha] = useState<string>("all");
  const [availableFichas, setAvailableFichas] = useState<string[]>([]);
  const [studentsTracking, setStudentsTracking] = useState<api.StudentTrackingItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [students, setStudents] = useState<User[]>([]);
  const [fichaRequests, setFichaRequests] = useState<api.ApiFichaRequest[]>([]);
  const [requestSearchTerm, setRequestSearchTerm] = useState("");
  const [requestStatusFilter, setRequestStatusFilter] = useState<"ALL" | "PENDIENTE" | "APROBADA" | "RECHAZADA">("ALL");
  const [isProcessingRequest, setIsProcessingRequest] = useState<number | null>(null);
  const [rejectModalRequest, setRejectModalRequest] = useState<api.ApiFichaRequest | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const teacherName = user?.name || sessionStorage.getItem("userName") || "Instructor";
  const teacherProgram = user?.program || sessionStorage.getItem("userProgram") || "";

  // Cargar datos reales desde API (Seguimiento de Aprendices y Pruebas en PostgreSQL)
  const loadDataFromApi = async (fichaOverride?: string) => {
    setIsLoading(true);
    const activeFicha = fichaOverride !== undefined ? fichaOverride : selectedFicha;
    const trackingParams = activeFicha && activeFicha !== "all" ? { ficha: activeFicha } : undefined;

    try {
      const [trackingRes, apiResults, apiUsers, apiRequests] = await Promise.all([
        api.getTeacherStudentsTracking(trackingParams).catch(err => {
          console.warn("[TeacherDashboard] Error loading student tracking:", err);
          return null;
        }),
        api.getTestResults().catch(err => {
          console.warn("[TeacherDashboard] Error loading test results:", err);
          return [] as api.ApiTestResult[];
        }),
        api.getUsers('student').catch(() => [] as api.ApiUser[]),
        api.getFichaRequests().catch(err => {
          console.warn("[TeacherDashboard] Error loading ficha requests:", err);
          return [] as api.ApiFichaRequest[];
        }),
      ]);

      const rawTracking: any = trackingRes;
      const trackingList: api.StudentTrackingItem[] = Array.isArray(rawTracking)
        ? rawTracking
        : (rawTracking?.students || []);

      const completedCount = (!Array.isArray(rawTracking) && rawTracking?.completed_count !== undefined)
        ? rawTracking.completed_count
        : trackingList.filter(s => s.status === 'COMPLETED' || s.has_records).length;

      const pendingCount = (!Array.isArray(rawTracking) && rawTracking?.pending_count !== undefined)
        ? rawTracking.pending_count
        : trackingList.filter(s => s.status === 'PENDING' || !s.has_records).length;

      const totalStudents = (!Array.isArray(rawTracking) && rawTracking?.total_students !== undefined)
        ? rawTracking.total_students
        : trackingList.length;

      const avgScore = (!Array.isArray(rawTracking) && rawTracking?.average_score !== undefined)
        ? rawTracking.average_score
        : (completedCount > 0
            ? Math.round(trackingList.filter(s => s.has_records).reduce((acc, s) => acc + s.average_score, 0) / completedCount)
            : 0);

      setMetrics({
        total_students: totalStudents,
        completed_count: completedCount,
        pending_count: pendingCount,
        average_score: avgScore,
      });

      setStudentsTracking(trackingList);

      // Extraer fichas disponibles para el filtro
      const fSet = new Set<string>();
      trackingList.forEach(s => {
        if (s.ficha) fSet.add(s.ficha);
      });
      (apiRequests || []).forEach(r => {
        if (r.ficha_code) fSet.add(r.ficha_code);
      });
      if (user?.ficha?.codigo) fSet.add(user.ficha.codigo);
      setAvailableFichas(Array.from(fSet));

      // Convertir resultados de API
      const convertedResults: TestResult[] = (apiResults || []).map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        studentProgram: r.program || r.studentProgram || r.student_program || (r.process as any)?.program || "",
        program: r.program || r.studentProgram || r.student_program || (r.process as any)?.program || "",
        ficha: r.ficha || (r.process as any)?.ficha || "",
        score: r.score,
        level: r.level,
        correctAnswers: r.correctAnswers,
        totalQuestions: r.totalQuestions,
        feedback: r.feedback,
        completedAt: r.completedAt,
        duration: r.duration,
        process: r.process,
        speaking_score: (r as any).speaking_score,
        writing_score: (r as any).writing_score,
        answers: r.answers || (r.process as any)?.answers || (r.process as any)?.userAnswers || [],
      }));

      // Convertir estudiantes de API
      const convertedStudents = (apiUsers || [])
        .filter((u) => {
          const email = (u.email || "").toLowerCase();
          const name = (u.name || "").toLowerCase();
          return !email.includes("santiagolegarda") && !name.includes("legarda");
        })
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          password: '',
          role: u.role as 'student',
          permissions: u.permissions,
          status: u.status,
          createdAt: new Date().toISOString().split('T')[0],
          program: u.program || '',
        }));

      setResults(convertedResults);
      setStudents(convertedStudents);
      setFichaRequests(apiRequests || []);
    } catch (error) {
      console.error("[TeacherDashboard] Error al cargar datos del API institucional:", error);
      setStudentsTracking([]);
      setResults([]);
      setStudents([]);
      setFichaRequests([]);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    loadDataFromApi();
  }, []);

  const handleApproveRequest = async (req: api.ApiFichaRequest) => {
    setIsProcessingRequest(req.request_id);
    try {
      await api.approveFichaRequest(req.request_id, String(user?.id || ''));
      toast.success(`Solicitud de ${req.learner_name} para ficha ${req.ficha_code} aprobada con éxito.`);
      await loadDataFromApi();
    } catch (error: any) {
      console.error("[TeacherDashboard] Error approving ficha request:", error);
      toast.error(error?.response?.data?.error || error?.message || "No se pudo aprobar la solicitud.");
    } finally {
      setIsProcessingRequest(null);
    }
  };

  const handleRejectRequest = async () => {
    if (!rejectModalRequest) return;
    setIsProcessingRequest(rejectModalRequest.request_id);
    try {
      await api.rejectFichaRequest(rejectModalRequest.request_id, rejectReason || "Rechazada por el instructor de ficha.");
      toast.info(`Solicitud de ${rejectModalRequest.learner_name} rechazada.`);
      setRejectModalRequest(null);
      setRejectReason("");
      await loadDataFromApi();
    } catch (error: any) {
      console.error("[TeacherDashboard] Error rejecting ficha request:", error);
      toast.error(error?.response?.data?.error || error?.message || "No se pudo rechazar la solicitud.");
    } finally {
      setIsProcessingRequest(null);
    }
  };

    const handleViewDetails = async (target: api.StudentTrackingItem | TestResult) => {
    let resultToView: TestResult | null = null;

    if ('email' in target || 'tests_history' in target) {
      const student = target as api.StudentTrackingItem;
      const studentDetailedTests = results.filter(r => String(r.userId) === String(student.id));
      if (studentDetailedTests.length > 0) {
        resultToView = { ...studentDetailedTests[0], skills_breakdown: student.skills_breakdown } as any;
      } else if (student.tests_history && student.tests_history.length > 0) {
        const h = student.tests_history[0];
        resultToView = {
          id: h.id,
          userId: student.id,
          userName: student.full_name || student.name,
          studentProgram: student.program,
          program: student.program,
          ficha: student.ficha,
          score: h.score,
          level: h.level,
          correctAnswers: h.correctAnswers || 0,
          totalQuestions: h.totalQuestions || 0,
          feedback: h.feedback || "",
          completedAt: h.completedAt || h.date,
          duration: h.duration || '~15:00',
          answers: h.answers || [],
          skills_breakdown: student.skills_breakdown,
        } as any;
      }
    } else {
      resultToView = target as TestResult;
    }

    if (!resultToView) return;

    setSelectedResult(resultToView);
    setFeedback(resultToView.feedback || "");

    if (resultToView.id) {
      try {
        const fullReview = await api.getExamReview(resultToView.id);
        if (fullReview) {
          const resolvedAnswers = fullReview.audit_questions || fullReview.answers || resultToView.answers || [];
          setSelectedResult(prev => ({
            ...prev,
            ...resultToView,
            ...fullReview,
            answers: resolvedAnswers,
          }));
          if (fullReview.feedback) {
            setFeedback(fullReview.feedback);
          }
        }
      } catch (err) {
        console.warn("[TeacherDashboard] Could not fetch detailed review, using local:", err);
      }
    }
  };

  const handleSaveFeedback = async () => {
    if (selectedResult) {
      try {
        await api.addFeedback(selectedResult.id, feedback);
        toast.success("Retroalimentación guardada con éxito");
      } catch (error) {
        console.log("[v0] Failed to save feedback to API", error);
        toast.error("No se pudo guardar la retroalimentación en el servidor");
      }
      
      // Actualizar estado local
      const updatedResults = results.map(r => 
        r.id === selectedResult.id ? { ...r, feedback } : r
      );
      setResults(updatedResults);
      setSelectedResult(null);
      setFeedback("");
    }
  };

  const pendingRequestsCount = fichaRequests.filter(r => r.status === "PENDIENTE").length;

  // Conteo reactivo y dinámico de niveles basado en los registros reales de PostgreSQL
  const basicoCount = studentsTracking.filter(s => s.has_records && (s.last_level.includes('A1') || s.last_level.includes('A2') || s.last_level.startsWith('A'))).length;
  const avanzadoCount = studentsTracking.filter(s => s.has_records && (s.last_level.includes('B1') || s.last_level.includes('B2') || s.last_level.startsWith('B'))).length;
  const evaluatedStudents = studentsTracking.filter(s => s.has_records);
  const totalEvaluated = basicoCount + avanzadoCount || (evaluatedStudents.length || 1);

  const totalTestsCount = studentsTracking.reduce((acc, s) => acc + (s.total_tests || 0), 0);
  const avgOverallScore = evaluatedStudents.length
    ? Math.round(evaluatedStudents.reduce((acc, s) => acc + s.average_score, 0) / evaluatedStudents.length)
    : 0;

  const stats = {
    totalStudents: studentsTracking.length || students.length,
    totalTests: totalTestsCount || results.length,
    averageScore: avgOverallScore,
    feedbackGiven: results.filter(r => r.feedback).length,
  };

  const levelDistribution = {
    basic: basicoCount,
    intermediate: avanzadoCount,
  };

  // Filtrado reactivo de aprendices en tiempo real
  const filteredStudents = studentsTracking.filter((s) => {
    // 1. Filtro por Pestañas Rápidas (Todos / Completadas / Pendientes)
    if (statusFilter === "COMPLETED" && s.status !== "COMPLETED" && !s.has_records) return false;
    if (statusFilter === "PENDING" && s.status !== "PENDING" && s.has_records) return false;

    // 2. Filtro por Nivel CEFR
    if (filterLevel === "A" && !(s.has_records && (s.last_level.includes('A1') || s.last_level.includes('A2') || s.last_level.startsWith('A')))) return false;
    if (filterLevel === "B" && !(s.has_records && (s.last_level.includes('B1') || s.last_level.includes('B2') || s.last_level.startsWith('B')))) return false;
    if (filterLevel === "pending" && (s.has_records || s.status === "COMPLETED")) return false;

    // 3. Búsqueda de texto
    const sTerm = searchTerm.toLowerCase().trim();
    if (!sTerm) return true;

    return (
      (s.full_name || s.name || "").toLowerCase().includes(sTerm) ||
      (s.email || "").toLowerCase().includes(sTerm) ||
      (s.document_number || s.doc_num || "").toLowerCase().includes(sTerm) ||
      (s.ficha || "").toLowerCase().includes(sTerm) ||
      (s.program || "").toLowerCase().includes(sTerm)
    );
  });

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 z-40">
        <div className="container mx-auto px-4 lg:px-8 h-full">
          <div className="flex items-center justify-between h-full">
            <div className="flex items-center gap-3">
              <BrandLogo size="sm" showSena={true} onClick={() => navigate("/")} />
              <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
              <span className="hidden sm:inline-block text-xs text-slate-500 font-medium">Seguimiento Formativo</span>
            </div>

            <div className="flex items-center gap-3">
              <RoleSwitcher />
              <HeaderActionTools />
              <button
                onClick={() => navigate('/instructor/dictionaries')}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sena-green/10 text-sena-green hover:bg-sena-green hover:text-white border border-sena-green/30 font-semibold text-xs sm:text-sm transition-all shadow-xs cursor-pointer"
                title="Gestión de Diccionarios Técnicos por Ficha"
              >
                <Languages className="w-4 h-4" />
                <span>Diccionarios Técnicos</span>
              </button>
              <UserAccountMenu accent="blue" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 lg:px-8 py-8">
        {/* Welcome */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <h2 className="text-2xl lg:text-3xl font-bold text-foreground mb-2">
            Bienvenido, {teacherName.split(' ')[0]}
          </h2>
          <p className="text-muted-foreground">
            Revisa el progreso de tus aprendices{teacherProgram ? ` de ${teacherProgram}` : ''} y brinda retroalimentación personalizada
          </p>
        </motion.div>

        {/* Acceso directo a Diccionarios Técnicos */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 p-4 rounded-2xl bg-gradient-to-r from-sena-blue/10 via-sena-green/10 to-transparent border border-sena-blue/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-sena-blue text-white flex items-center justify-center flex-shrink-0 shadow-sm">
              <Languages className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">Gestión de Diccionarios Técnicos Especializados</h3>
              <p className="text-xs text-muted-foreground">
                Consulta y alimenta el vocabulario técnico de inglés para los aprendices de tus fichas asignadas.
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/dictionary')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sena-blue text-white hover:bg-sena-blue/90 text-xs sm:text-sm font-semibold transition-all shadow-sm cursor-pointer whitespace-nowrap self-stretch sm:self-auto justify-center"
          >
            <span>Abrir Diccionario →</span>
          </button>
        </motion.div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 mb-8 border-b border-border pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("students")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "students"
                ? "bg-sena-green text-white shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Seguimiento de Aprendices</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ficha_requests")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "ficha_requests"
                ? "bg-sena-green text-white shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Inbox className="w-4 h-4" />
            <span>Bandeja de Fichas</span>
            {pendingRequestsCount > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
                activeTab === "ficha_requests"
                  ? "bg-white text-sena-green"
                  : "bg-amber-100 text-amber-800"
              }`}>
                {pendingRequestsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate("/instructor/dictionaries")}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-all cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            <span>Gestor de Vocabulario</span>
          </button>
        </div>

        {activeTab === "students" ? (
          <>
            {/* 1. Tarjetas Superiores de Métricas (Estilo SENA / MatDash) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              {/* Total Aprendices */}
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05 }}
                className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md transition-all flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Total Aprendices
                  </span>
                  <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1">
                    {metrics.total_students}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Matriculados en la ficha
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-sena-blue/10 text-sena-blue flex items-center justify-center shrink-0">
                  <Users className="w-6 h-6" strokeWidth={1.8} />
                </div>
              </motion.div>

              {/* Actividades Completadas */}
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md transition-all flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Actividades Completadas
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <h3 className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                      {metrics.completed_count}
                    </h3>
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                      {metrics.total_students > 0 ? Math.round((metrics.completed_count / metrics.total_students) * 100) : 0}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Evaluaciones finalizadas
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" strokeWidth={1.8} />
                </div>
              </motion.div>

              {/* Actividades Pendientes */}
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md transition-all flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Actividades Pendientes
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <h3 className="text-3xl font-extrabold text-amber-600 dark:text-amber-400">
                      {metrics.pending_count}
                    </h3>
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                      {metrics.total_students > 0 ? Math.round((metrics.pending_count / metrics.total_students) * 100) : 0}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Sin presentar evaluación
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800 flex items-center justify-center shrink-0">
                  <Clock className="w-6 h-6" strokeWidth={1.8} />
                </div>
              </motion.div>

              {/* Promedio Grupal */}
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md transition-all flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Promedio Grupal
                  </span>
                  <h3 className={`text-3xl font-extrabold mt-1 ${metrics.average_score >= 60 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}`}>
                    {metrics.average_score}%
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Rendimiento general de la ficha
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-[#39A900]/10 text-[#39A900] flex items-center justify-center shrink-0">
                  <TrendingUp className="w-6 h-6" strokeWidth={1.8} />
                </div>
              </motion.div>
            </div>

            {/* 2. Filtro Rápido por Pestañas y Controles de Búsqueda */}
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-border shadow-xs mb-6 space-y-4"
            >
              {/* Botones tipo píldora interactivos sobre la tabla */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("ALL")}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs ${
                      statusFilter === "ALL"
                        ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    <span>Todos</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                      statusFilter === "ALL"
                        ? "bg-white/20 text-white dark:bg-slate-800 dark:text-white"
                        : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                    }`}>
                      {metrics.total_students}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStatusFilter("COMPLETED")}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs ${
                      statusFilter === "COMPLETED"
                        ? "bg-emerald-600 text-white"
                        : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Completadas</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                      statusFilter === "COMPLETED"
                        ? "bg-white/20 text-white"
                        : "bg-emerald-200/80 dark:bg-emerald-800 text-emerald-900 dark:text-emerald-100"
                    }`}>
                      {metrics.completed_count}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStatusFilter("PENDING")}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs ${
                      statusFilter === "PENDING"
                        ? "bg-amber-600 text-white"
                        : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/60"
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Pendientes</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                      statusFilter === "PENDING"
                        ? "bg-white/20 text-white"
                        : "bg-amber-200/80 dark:bg-amber-800 text-amber-900 dark:text-amber-100"
                    }`}>
                      {metrics.pending_count}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground font-medium">
                    Filtrando: <strong className="text-foreground">{filteredStudents.length}</strong> de {metrics.total_students}
                  </span>
                </div>
              </div>

              {/* Búsqueda, Nivel CEFR y Selector de Ficha */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" strokeWidth={1.8} />
                  <input
                    type="text"
                    placeholder="Buscar por nombre, documento o correo institucional..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-sena-blue/50 text-xs sm:text-sm"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="relative min-w-[170px]">
                  <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" strokeWidth={1.8} />
                  <select
                    value={filterLevel}
                    onChange={(e) => setFilterLevel(e.target.value)}
                    className="w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-sena-blue/50 appearance-none cursor-pointer text-xs sm:text-sm font-medium"
                  >
                    <option value="all">Todos los niveles</option>
                    <option value="A">Nivel A (A1-A2)</option>
                    <option value="B">Nivel B (B1-B2)</option>
                    <option value="pending">Sin evaluar</option>
                  </select>
                </div>

                <div className="relative min-w-[180px]">
                  <select
                    value={selectedFicha}
                    onChange={(e) => {
                      const newFicha = e.target.value;
                      setSelectedFicha(newFicha);
                      loadDataFromApi(newFicha);
                    }}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/60 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-sena-blue/50 text-xs sm:text-sm font-semibold text-foreground cursor-pointer"
                  >
                    <option value="all">Todas mis Fichas</option>
                    {availableFichas.map(f => (
                      <option key={f} value={f}>Ficha: {f}</option>
                    ))}
                  </select>
                </div>
              </div>
            </motion.div>

            {/* 3. Tabla de Seguimiento Pedagógico */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-border shadow-sm overflow-hidden mb-8">
              <div className="p-5 border-b border-border bg-slate-50/60 dark:bg-slate-800/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
                    <span>Seguimiento Pedagógico de Aprendices</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold">
                      {filteredStudents.length} aprendiz{filteredStudents.length !== 1 ? 'es' : ''}
                    </span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Supervisión de avances formativos y actividades evaluativas para acompañamiento docente
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => loadDataFromApi()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-border text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer self-end sm:self-auto"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                  <span>Actualizar</span>
                </button>
              </div>

              {isLoading ? (
                <div className="p-8 space-y-4">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-14 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="text-center py-16 px-4">
                  <Users className="w-14 h-14 text-muted-foreground/30 mx-auto mb-3" strokeWidth={1.5} />
                  <h4 className="text-base font-bold text-foreground mb-1">No se encontraron aprendices</h4>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    No hay aprendices que coincidan con la búsqueda, estado o ficha seleccionada.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-slate-50/80 dark:bg-slate-800/60 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        <th className="py-3.5 px-5">Aprendiz</th>
                        <th className="py-3.5 px-5">Documento</th>
                        <th className="py-3.5 px-5">Estado de la Actividad</th>
                        <th className="py-3.5 px-5">Desempeño / Nivel</th>
                        <th className="py-3.5 px-5">Fecha de Entrega</th>
                        <th className="py-3.5 px-5 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-sm">
                      {filteredStudents.map((student, idx) => {
                        const isCompleted = student.status === "COMPLETED" || student.has_records;
                        const studentDetailedTests = results.filter(r => String(r.userId) === String(student.id));
                        const hasAuditDetails = isCompleted && (studentDetailedTests.length > 0 || (student.tests_history && student.tests_history.length > 0));

                        return (
                          <motion.tr
                            key={student.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.02 * Math.min(idx, 15) }}
                            className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            {/* 1. Aprendiz: Nombre completo y correo institucional */}
                            <td className="py-4 px-5">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-sena-green/10 text-sena-green border border-sena-green/20 flex items-center justify-center font-bold text-sm shrink-0">
                                  {(student.full_name || student.name || "A").charAt(0).toUpperCase()}
                                </div>
                                <div className="min-w-0 max-w-[240px]">
                                  <p className="font-bold text-foreground text-sm truncate" title={student.full_name || student.name}>
                                    {student.full_name || student.name}
                                  </p>
                                  <p className="text-xs text-muted-foreground truncate" title={student.email}>
                                    {student.email || "Sin correo registrado"}
                                  </p>
                                  <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="text-[10px] text-slate-500 font-medium truncate">
                                      {student.program || "ADSO"} {student.ficha ? `• Ficha ${student.ficha}` : ""}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* 2. Documento */}
                            <td className="py-4 px-5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              {student.document_number || student.doc_num || (
                                <span className="text-slate-400 italic">No registrado</span>
                              )}
                            </td>

                            {/* 3. Estado de la Actividad */}
                            <td className="py-4 px-5">
                              {isCompleted ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 whitespace-nowrap shadow-xs">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>✓ Completada</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap shadow-xs">
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>⏳ Pendiente</span>
                                </span>
                              )}
                            </td>

                            {/* 4. Desempeño / Nivel CEFR y Desglose por Habilidad */}
                            <td className="py-4 px-5">
                              {isCompleted ? (
                                <div className="space-y-1.5 min-w-[200px] max-w-[250px]">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className={`font-bold ${
                                      student.average_score >= 60 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                                    }`}>
                                      {typeof student.score_percentage === "number"
                                        ? `${student.score_percentage}%`
                                        : (student.score_percentage_formatted || student.score_percentage || `${student.average_score}%`)}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                                      (student.level || "").startsWith("B") || (student.level || "").startsWith("C") || (student.last_level || "").startsWith("B")
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                                        : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                                    }`}>
                                      {student.level && student.level !== "Sin presentar" ? student.level : student.last_level}
                                    </span>
                                  </div>
                                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all duration-500 ${
                                        student.average_score >= 60 ? "bg-emerald-500" : "bg-amber-500"
                                      }`}
                                      style={{ width: `${Math.min(Math.max(student.average_score, 5), 100)}%` }}
                                    />
                                  </div>
                                  {student.skills_breakdown && (
                                    <div className="grid grid-cols-4 gap-1 pt-0.5 text-[10px] font-semibold">
                                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 text-center" title="Reading">
                                        R:{student.skills_breakdown.Reading ?? student.reading_score ?? student.average_score}%
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 text-center" title="Listening">
                                        L:{student.skills_breakdown.Listening ?? student.listening_score ?? student.average_score}%
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-center" title="Writing">
                                        W:{student.skills_breakdown.Writing ?? student.writing_score ?? student.average_score}%
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-center" title="Speaking">
                                        S:{student.skills_breakdown.Speaking ?? student.speaking_score ?? student.average_score}%
                                      </span>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400 dark:text-slate-500 italic">
                                  Sin registro
                                </span>
                              )}
                            </td>

                            {/* 5. Fecha de Entrega */}
                            <td className="py-4 px-5 text-xs text-slate-600 dark:text-slate-400">
                              {isCompleted && (student.completed_at || student.last_test_date) ? (
                                <div className="space-y-0.5">
                                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                                    {student.completed_at || student.last_test_date}
                                  </p>
                                  {student.total_tests > 1 && (
                                    <p className="text-[10px] text-slate-400">
                                      {student.total_tests} intentos registrados
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400 dark:text-slate-500 italic">
                                  Aún no presentada
                                </span>
                              )}
                            </td>

                            {/* 6. Acción */}
                            <td className="py-4 px-5 text-right">
                              {hasAuditDetails ? (
                                <button
                                  type="button"
                                  onClick={() => handleViewDetails(student)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sena-blue hover:bg-sena-blue-light text-white rounded-xl transition-all text-xs font-semibold shadow-xs cursor-pointer"
                                  title="Revisar intento y retroalimentar"
                                >
                                  <Eye className="w-3.5 h-3.5" strokeWidth={1.8} />
                                  <span>Revisar</span>
                                </button>
                              ) : isCompleted ? (
                                <span className="text-xs text-emerald-600 font-medium">Registrado</span>
                              ) : (
                                <span className="text-xs text-amber-600/80 font-medium">Pendiente</span>
                              )}
                            </td>
                          </motion.tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-6">
            {/* Header info */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-border shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-sena-green/10 flex items-center justify-center text-sena-green">
                  <UserCheck className="w-6 h-6" strokeWidth={1.8} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-foreground tracking-tight">
                    Gestión de Solicitudes de Ficha
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Como docente responsable, revisa y aprueba o rechaza a los aprendices postulados para tus fichas formativas.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadDataFromApi()}
                  className="p-2.5 rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                  title="Actualizar solicitudes"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-border shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pendientes</span>
                  <h4 className="text-2xl font-extrabold text-amber-600 mt-1">
                    {fichaRequests.filter(r => r.status === "PENDIENTE").length}
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Por validar por ti</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                  <Clock className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-border shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Aprobadas</span>
                  <h4 className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {fichaRequests.filter(r => r.status === "APROBADA").length}
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Aprendices vinculados</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-border shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rechazadas</span>
                  <h4 className="text-2xl font-extrabold text-rose-600 mt-1">
                    {fichaRequests.filter(r => r.status === "RECHAZADA").length}
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">No matriculadas</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
                  <X className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-border shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Solicitudes</span>
                  <h4 className="text-2xl font-extrabold text-foreground mt-1">
                    {fichaRequests.length}
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Tus fichas asignadas</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-sena-blue/10 text-sena-blue flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Filters */}
            <div className="bg-white rounded-2xl border border-border p-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={requestSearchTerm}
                  onChange={(e) => setRequestSearchTerm(e.target.value)}
                  placeholder="Buscar aprendiz, email o código de ficha..."
                  className="w-full pl-9 pr-4 py-2 border border-border rounded-xl text-xs outline-none focus:ring-2 focus:ring-sena-green focus:border-transparent bg-background"
                />
                {requestSearchTerm && (
                  <button
                    type="button"
                    onClick={() => setRequestSearchTerm("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                {(["ALL", "PENDIENTE", "APROBADA", "RECHAZADA"] as const).map((st) => {
                  const count = st === "ALL" ? fichaRequests.length : fichaRequests.filter(r => r.status === st).length;
                  const labels: Record<string, string> = {
                    ALL: "Todas",
                    PENDIENTE: "Pendientes",
                    APROBADA: "Aprobadas",
                    RECHAZADA: "Rechazadas",
                  };
                  const isActive = requestStatusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRequestStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        isActive
                          ? "bg-sena-green text-white shadow-xs"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span>{labels[st]}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden">
              {(() => {
                const filtered = fichaRequests.filter((req) => {
                  const matchesStatus = requestStatusFilter === "ALL" || req.status === requestStatusFilter;
                  const term = requestSearchTerm.toLowerCase().trim();
                  if (!term) return matchesStatus;
                  const matchesSearch =
                    (req.learner_name || "").toLowerCase().includes(term) ||
                    (req.learner_email || "").toLowerCase().includes(term) ||
                    (req.ficha_code || "").toLowerCase().includes(term) ||
                    (req.program_name || "").toLowerCase().includes(term);
                  return matchesStatus && matchesSearch;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="py-16 text-center text-muted-foreground space-y-2">
                      <Inbox className="w-10 h-10 mx-auto text-slate-300" strokeWidth={1.5} />
                      <p className="text-sm font-semibold">No hay solicitudes de ficha pendientes o con los filtros seleccionados</p>
                      <p className="text-xs text-muted-foreground">Las solicitudes de aprendices para tus fichas asignadas aparecerán aquí.</p>
                    </div>
                  );
                }

                return (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                          <th className="py-3.5 px-4">Aprendiz</th>
                          <th className="py-3.5 px-4">Programa Actual</th>
                          <th className="py-3.5 px-4">Ficha Solicitada</th>
                          <th className="py-3.5 px-4">Fecha Solicitud</th>
                          <th className="py-3.5 px-4">Estado</th>
                          <th className="py-3.5 px-4 text-right">Acciones de Docente</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-xs">
                        {filtered.map((req) => (
                          <tr key={req.request_id} className="hover:bg-muted/30 transition-colors">
                            <td className="py-3.5 px-4 min-w-0 max-w-[240px]">
                              <p className="font-bold text-foreground text-sm truncate" title={req.learner_name}>{req.learner_name}</p>
                              <p className="text-muted-foreground text-xs truncate" title={req.learner_email}>{req.learner_email}</p>
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground font-medium">
                              {req.current_program || "Programa inicial"}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-bold text-sena-blue text-xs">{req.ficha_code}</span>
                              <p className="text-xs text-muted-foreground truncate max-w-xs">{req.program_name}</p>
                            </td>
                            <td className="py-3.5 px-4 text-muted-foreground">
                              {new Date(req.created_at).toLocaleDateString("es-CO", {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              })}
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-bold text-[11px] border ${
                                  req.status === "APROBADA"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : req.status === "RECHAZADA"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200"
                                }`}
                              >
                                {req.status === "APROBADA"
                                  ? "Aprobada"
                                  : req.status === "RECHAZADA"
                                  ? "Rechazada"
                                  : "Pendiente"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {req.status === "PENDIENTE" ? (
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    disabled={isProcessingRequest === req.request_id}
                                    onClick={() => handleApproveRequest(req)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sena-green hover:bg-sena-green-dark text-white font-semibold text-xs shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                                    title="Aprobar y asignar a ficha"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Aprobar y Asignar a Ficha</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isProcessingRequest === req.request_id}
                                    onClick={() => {
                                      setRejectModalRequest(req);
                                      setRejectReason("");
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-destructive/10 hover:bg-destructive/20 text-destructive font-semibold text-xs transition-all disabled:opacity-50 cursor-pointer"
                                    title="Rechazar solicitud"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Rechazar</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground font-medium">
                                  {req.status === "APROBADA" ? "Matriculado en tu ficha" : (req.admin_notes || "Solicitud rechazada")}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </main>

      {/* Reject Modal */}
      <AnimatePresence>
        {rejectModalRequest && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between p-5 border-b border-border">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                    <X className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-foreground text-base">Rechazar Solicitud de Ficha</h3>
                </div>
                <button
                  onClick={() => setRejectModalRequest(null)}
                  className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3">
                <p className="text-xs text-muted-foreground">
                  Estás a punto de rechazar la solicitud de <strong className="text-foreground">{rejectModalRequest.learner_name}</strong> para la ficha <strong className="text-sena-blue">{rejectModalRequest.ficha_code}</strong> ({rejectModalRequest.program_name}).
                </p>

                <div>
                  <label className="text-xs font-semibold text-foreground mb-1 block">
                    Motivo o Justificación (Opcional):
                  </label>
                  <textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    rows={3}
                    placeholder="Ej. Cupo completo, ficha no correspondiente, prerrequisitos pendientes..."
                    className="w-full px-3 py-2 border border-border rounded-xl text-xs outline-none focus:ring-2 focus:ring-rose-500/50 resize-none bg-background"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 p-4 border-t border-border bg-muted/20">
                <button
                  type="button"
                  onClick={() => setRejectModalRequest(null)}
                  className="px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted rounded-xl transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isProcessingRequest === rejectModalRequest.request_id}
                  onClick={handleRejectRequest}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  Confirmar Rechazo
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Detail Modal */}
      <AnimatePresence>
        {selectedResult && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl w-full max-w-2xl my-8 shadow-2xl"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between p-6 border-b border-border">
                <div>
                  <h3 className="text-xl font-bold text-foreground">Detalle de Prueba</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <p className="text-sm font-medium text-muted-foreground">{selectedResult.userName}</p>
                    <span className="text-xs px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
                      {selectedResult.program || selectedResult.studentProgram || "ADSO"} {selectedResult.ficha ? `· Ficha ${selectedResult.ficha}` : ""}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => { setSelectedResult(null); setFeedback(""); }}
                  className="p-2 hover:bg-muted rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" strokeWidth={1.8} />
                </button>
              </div>

              <div className="p-6 space-y-6">
                {/* Summary Stats */}
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <p className="text-sm text-muted-foreground mb-1">Puntuacion</p>
                    <p className={`text-3xl font-bold ${
                      selectedResult.score >= ((selectedResult.level || "").startsWith("B") ? 65 : 60)
                        ? 'text-sena-green'
                        : 'text-destructive'
                    }`}>{selectedResult.score}%</p>
                  </div>
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <p className="text-sm text-muted-foreground mb-1">Nivel</p>
                    <p className="text-3xl font-bold text-foreground">{selectedResult.level}</p>
                  </div>
                  <div className="bg-muted/50 rounded-xl p-4 text-center">
                    <p className="text-sm text-muted-foreground mb-1">Correctas</p>
                    <p className="text-3xl font-bold text-foreground">
                      {selectedResult.correctAnswers}/{selectedResult.totalQuestions}
                    </p>
                  </div>
                </div>

                {/* 4 Competencias Pedagógicas Institucionales */}
                {(() => {
                  const compKeys = [
                    { id: "Reading", label: "Reading - Vocabulario", icon: BookOpen, color: "text-indigo-600", bg: "bg-indigo-50/80 border-indigo-200" },
                    { id: "Writing", label: "Writing - Gramática y Sintaxis", icon: PenTool, color: "text-emerald-600", bg: "bg-emerald-50/80 border-emerald-200" },
                    { id: "Listening", label: "Listening", icon: Headphones, color: "text-sky-600", bg: "bg-sky-50/80 border-sky-200" },
                    { id: "Speaking", label: "Speaking", icon: Mic, color: "text-rose-600", bg: "bg-rose-50/80 border-rose-200" },
                  ];

                  const ansList = selectedResult.answers || [];
                  const processObj = ((selectedResult as any).process || {}) as any;
                  const procCompScores = processObj.competencyScores || processObj.competency_scores || {};
                  const procAbility = processObj.breakdown?.by_ability || {};

                  const compBreakdown = compKeys.map((c) => {
                    const matched = ansList.filter((a: any) => {
                      const comp = (a.competence || a.competency || a.category || "").toLowerCase();
                      if (c.id === "Reading") return comp.includes("read") || comp.includes("vocab");
                      if (c.id === "Writing") return comp.includes("writ") || comp.includes("gramm") || comp.includes("sintax");
                      if (c.id === "Listening") return comp.includes("listen") || comp.includes("audio");
                      if (c.id === "Speaking") return comp.includes("speak") || comp.includes("oral");
                      return false;
                    });
                    const count = matched.length;
                    let pct = 0;
                    if (count > 0) {
                      const correct = matched.filter((m: any) => m.is_correct || m.isCorrect).length;
                      pct = Math.round((correct / count) * 100);
                    } else {
                      // Si no hay reactivos detallados, usar competencyScores o desglose por habilidad de process
                      const sb = ((selectedResult as any).skills_breakdown || {}) as any;
                      const fromProc = sb[c.id] ?? procCompScores[c.id] ?? procCompScores[c.id.toLowerCase()] ?? procAbility[c.id]?.score;
                      if (fromProc !== undefined && typeof fromProc === "number") {
                        pct = fromProc;
                      } else if (c.id === "Speaking" && (selectedResult as any).speaking_score !== undefined) {
                        pct = (selectedResult as any).speaking_score;
                      } else if (c.id === "Writing" && (selectedResult as any).writing_score !== undefined) {
                        pct = (selectedResult as any).writing_score;
                      } else {
                        pct = selectedResult.score;
                      }
                    }
                    return { ...c, pct, count };
                  });

                  return (
                    <div>
                      <h4 className="text-xs font-bold uppercase text-slate-500 tracking-wider mb-2.5">
                        Desglose de Competencias (4 Macro-habilidades)
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {compBreakdown.map((item) => {
                          const IconComp = item.icon;
                          return (
                            <div key={item.id} className={`p-3 rounded-xl border ${item.bg}`}>
                              <div className="flex items-center gap-1.5 mb-1">
                                <IconComp className={`w-3.5 h-3.5 ${item.color}`} />
                                <span className="text-[11px] font-bold text-slate-800 truncate" title={item.label}>
                                  {item.label}
                                </span>
                              </div>
                              <p className={`text-lg font-black ${item.pct >= 70 ? "text-emerald-700" : item.pct >= 50 ? "text-amber-700" : "text-rose-700"}`}>
                                {item.pct}%
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {item.count > 0 ? `${item.count} evaluados` : "Estimado"}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Question-by-Question Pedagogical Audit */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-semibold text-foreground">Auditoría Pedagógica de Preguntas</h4>
                    <span className="text-xs text-muted-foreground">
                      {selectedResult.answers?.length || selectedResult.totalQuestions || 0} reactivos auditados
                    </span>
                  </div>

                  {selectedResult.answers && selectedResult.answers.length > 0 ? (
                    <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                      {selectedResult.answers.map((ans, idx) => (
                        <QuestionAuditCard
                          key={(ans as any).question_id || ans.questionId || idx}
                          item={ans as any}
                          index={idx}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="p-4 bg-muted/40 rounded-xl text-center text-xs text-muted-foreground border border-dashed border-border">
                      No hay desglose individual de reactivos disponible para este intento.
                    </p>
                  )}
                </div>

                {/* Feedback Section */}
                <div>
                  <label className="flex items-center gap-2 font-semibold text-foreground mb-3">
                    <MessageSquare className="w-5 h-5 text-sena-blue" strokeWidth={1.8} />
                    Retroalimentación para el aprendiz
                  </label>
                  <textarea
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    rows={4}
                    placeholder="Escribe tus comentarios y recomendaciones pedagógicas para el aprendiz..."
                    className="w-full px-4 py-3 bg-muted/50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-sena-blue/50 resize-none"
                  />
                  {selectedResult.feedback ? (
                    <p className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5 text-sena-green shrink-0" />
                      <span>Última retroalimentación guardada: "{selectedResult.feedback}"</span>
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Pendiente de retroalimentación por parte del instructor asignado.</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex gap-3 p-6 border-t border-border">
                <button
                  onClick={handleSaveFeedback}
                  className="flex-1 flex items-center justify-center gap-2 bg-sena-green text-white py-3 rounded-xl hover:bg-sena-green-dark transition-all font-medium cursor-pointer"
                >
                  <Send className="w-5 h-5" strokeWidth={1.8} />
                  Enviar Retroalimentación
                </button>
                <button
                  onClick={() => { setSelectedResult(null); setFeedback(""); }}
                  className="flex-1 bg-muted text-muted-foreground py-3 rounded-xl hover:bg-muted/80 transition-all font-medium cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default TeacherDashboard;
