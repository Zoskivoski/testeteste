import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Clock,
  FileSpreadsheet,
  Filter,
  MapPin,
  MoonStar,
  Search,
  Sun,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getNreName } from "@/constants/nre";
import { useLocalStorageState } from "@/hooks/use-local-storage-state";
import { useThemePreference } from "@/hooks/use-theme-preference";
import { parseBrazilianDate } from "@/lib/date";
import { filterDashboardRecords, getAvailableNres, getAvailableTechnicians } from "@/lib/dashboard-filters";
import { enrichProcessRecord, formatInteressado } from "@/lib/process-metadata";
import { cn } from "@/lib/utils";
import type { ProcessRecord } from "@/types/process";
import logoSeed from "@/assets/logo-seed.png";
import logoUtgi from "@/assets/logo-utgi.png";

interface DashboardViewProps {
  data: ProcessRecord[];
  onReset: () => void;
}

type SortField = "diasAtraso" | "dataEnvio" | "protocolo";
type SortDir = "asc" | "desc";

const ITEMS_PER_PAGE = 12;
const ALL_TECHNICIANS = "__all__";
const TECHNICIAN_STORAGE_KEY = "processseed-technician";
const CHART_COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(var(--chart-6))",
  "hsl(var(--chart-7))",
  "hsl(var(--chart-8))",
];

function buildProtocolUrl(protocolo: string): string {
  const cleaned = protocolo.replace(/[.\s-]/g, "");
  return `https://www.eprotocolo.pr.gov.br/spiweb/consultarProtocoloDigital.do?action=pesquisar&numeroProtocolo=${cleaned}`;
}

function getSortableTimestamp(dateValue: string): number {
  return parseBrazilianDate(dateValue)?.getTime() ?? 0;
}

function getPageNumbers(currentPage: number, totalPages: number) {
  const pages: (number | "ellipsis")[] = [];

  if (totalPages <= 7) {
    for (let index = 1; index <= totalPages; index += 1) {
      pages.push(index);
    }
    return pages;
  }

  pages.push(1);
  if (currentPage > 3) pages.push("ellipsis");

  for (let index = Math.max(2, currentPage - 1); index <= Math.min(totalPages - 1, currentPage + 1); index += 1) {
    pages.push(index);
  }

  if (currentPage < totalPages - 2) pages.push("ellipsis");
  pages.push(totalPages);

  return pages;
}

function getSeverity(dias: number) {
  if (dias >= 15) {
    return {
      label: "Crítico",
      className: "bg-destructive/[0.12] text-destructive border-destructive/20",
    };
  }

  if (dias >= 7) {
    return {
      label: "Alto",
      className: "bg-warning/[0.15] text-warning-foreground border-warning/25",
    };
  }

  return {
    label: "Moderado",
    className: "bg-primary/[0.12] text-primary border-primary/20",
  };
}

function StatCard({
  label,
  value,
  helper,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  helper: string;
  icon: LucideIcon;
  tone: "blue" | "amber" | "red" | "green";
}) {
  const glowClass = {
    blue: "kpi-glow-blue",
    amber: "kpi-glow-amber",
    red: "kpi-glow-red",
    green: "kpi-glow-green",
  }[tone];

  const iconClass = {
    blue: "bg-primary/[0.12] text-primary",
    amber: "bg-warning/[0.18] text-warning-foreground",
    red: "bg-destructive/[0.12] text-destructive",
    green: "bg-accent/[0.12] text-accent",
  }[tone];

  return (
    <div className={cn("glass-card-elevated rounded-3xl p-5 sm:p-6", glowClass)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</span>
        <div className={cn("rounded-2xl p-2", iconClass)}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="text-3xl font-display font-bold tracking-tight text-foreground">{value}</p>
      <p className="mt-2 text-sm text-muted-foreground">{helper}</p>
    </div>
  );
}

function HeaderPill({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center rounded-2xl border border-white/[0.16] bg-white/10 px-4 text-white shadow-sm backdrop-blur-md">
      {children}
    </div>
  );
}

const DashboardView = ({ data, onReset }: DashboardViewProps) => {
  const { isDark, setTheme, theme } = useThemePreference();
  const [selectedTechnician, setSelectedTechnician] = useLocalStorageState<string>(TECHNICIAN_STORAGE_KEY, ALL_TECHNICIANS);
  const [selectedNreSiglas, setSelectedNreSiglas] = useState<string[]>([]);
  const [isNrePopoverOpen, setIsNrePopoverOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sortField, setSortField] = useState<SortField>("diasAtraso");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const records = useMemo(() => data.map(enrichProcessRecord), [data]);
  const technicianOptions = useMemo(() => getAvailableTechnicians(records), [records]);
  const nreOptions = useMemo(() => getAvailableNres(records), [records]);

  useEffect(() => {
    if (selectedTechnician === ALL_TECHNICIANS || technicianOptions.includes(selectedTechnician)) return;
    setSelectedTechnician(ALL_TECHNICIANS);
  }, [selectedTechnician, setSelectedTechnician, technicianOptions]);

  useEffect(() => {
    const availableSiglas = new Set(nreOptions.map((option) => option.sigla));
    setSelectedNreSiglas((current) => {
      const next = current.filter((sigla) => availableSiglas.has(sigla));
      return next.length === current.length ? current : next;
    });
  }, [nreOptions]);

  useEffect(() => {
    setPage(1);
  }, [search, selectedTechnician, selectedNreSiglas]);

  const filteredRecords = useMemo(
    () =>
      filterDashboardRecords(records, {
        nreSiglas: selectedNreSiglas,
        technician: selectedTechnician === ALL_TECHNICIANS ? null : selectedTechnician,
      }),
    [records, selectedNreSiglas, selectedTechnician],
  );

  const ativos = useMemo(() => filteredRecords.filter((record) => !record.encerrado), [filteredRecords]);
  const encerrados = useMemo(() => filteredRecords.filter((record) => record.encerrado), [filteredRecords]);
  const atrasados = useMemo(() => ativos.filter((record) => record.emAtraso), [ativos]);

  const percentAtraso = ativos.length > 0 ? (atrasados.length / ativos.length) * 100 : 0;
  const maiorAtraso = useMemo(() => Math.max(0, ...atrasados.map((record) => record.diasAtraso)), [atrasados]);

  const topAssuntosData = useMemo(() => {
    const counts: Record<string, number> = {};

    for (const record of ativos) {
      const assunto = record.palavraChave?.trim();
      if (!assunto || assunto === "null") continue;
      counts[assunto] = (counts[assunto] ?? 0) + 1;
    }

    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((left, right) => right.value - left.value)
      .slice(0, 5);
  }, [ativos]);

  const statusData = useMemo(
    () =>
      [
        { name: "Estoque ativo", value: ativos.length, fill: CHART_COLORS[0] },
        { name: "Encerrados", value: encerrados.length, fill: CHART_COLORS[2] },
      ].filter((item) => item.value > 0),
    [ativos.length, encerrados.length],
  );

  const atrasoPorSetor = useMemo(() => {
    const counts: Record<string, number> = {};

    for (const record of atrasados) {
      counts[record.localLabel] = (counts[record.localLabel] ?? 0) + 1;
    }

    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((left, right) => right.value - left.value)
      .slice(0, 8);
  }, [atrasados]);

  const filteredAtrasados = useMemo(() => {
    const normalizedSearch = search.toLowerCase().trim();
    let list = [...atrasados];

    if (normalizedSearch) {
      list = list.filter((record) =>
        [
          record.protocolo,
          record.tipoProcesso,
          record.interessado,
          record.palavraChave,
          record.localLabel,
        ].some((value) => value?.toLowerCase().includes(normalizedSearch)),
      );
    }

    list.sort((left, right) => {
      let comparison = 0;

      switch (sortField) {
        case "diasAtraso":
          comparison = left.diasAtraso - right.diasAtraso;
          break;
        case "protocolo":
          comparison = left.protocolo.localeCompare(right.protocolo, "pt-BR");
          break;
        case "dataEnvio":
          comparison = getSortableTimestamp(left.dataEnvio) - getSortableTimestamp(right.dataEnvio);
          break;
      }

      return sortDir === "asc" ? comparison : -comparison;
    });

    return list;
  }, [atrasados, search, sortDir, sortField]);

  const totalPages = Math.ceil(filteredAtrasados.length / ITEMS_PER_PAGE);

  useEffect(() => {
    if (totalPages === 0 && page !== 1) {
      setPage(1);
      return;
    }

    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const paginatedData = filteredAtrasados.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const hasGlobalFilters = selectedNreSiglas.length > 0 || selectedTechnician !== ALL_TECHNICIANS;

  const tooltipContentStyle = useMemo(
    () => ({
      background: isDark ? "rgba(17, 25, 40, 0.96)" : "rgba(255, 255, 255, 0.97)",
      backdropFilter: "blur(14px)",
      border: isDark ? "1px solid rgba(148, 163, 184, 0.18)" : "1px solid hsl(210, 18%, 87%)",
      borderRadius: "14px",
      boxShadow: isDark ? "0 18px 48px rgba(2, 8, 23, 0.34)" : "0 14px 36px rgba(15, 23, 42, 0.12)",
      color: isDark ? "rgba(241, 245, 249, 0.96)" : "rgba(15, 23, 42, 0.92)",
      fontSize: "12px",
    }),
    [isDark],
  );

  const chartAxisColor = isDark ? "rgba(203, 213, 225, 0.75)" : "hsl(210, 10%, 46%)";
  const chartGridColor = isDark ? "rgba(148, 163, 184, 0.14)" : "hsl(210, 18%, 87%)";

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "diasAtraso" ? "desc" : "asc");
    }

    setPage(1);
  };

  const toggleNreFilter = (sigla: string) => {
    setSelectedNreSiglas((current) =>
      current.includes(sigla) ? current.filter((item) => item !== sigla) : [...current, sigla],
    );
  };

  const clearGlobalFilters = () => {
    setSelectedNreSiglas([]);
    setSelectedTechnician(ALL_TECHNICIANS);
    setPage(1);
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) {
      return <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground/60" />;
    }

    return sortDir === "asc" ? (
      <ChevronUp className="h-3.5 w-3.5 text-primary" />
    ) : (
      <ChevronDown className="h-3.5 w-3.5 text-primary" />
    );
  };

  const SortableHead = ({
    field,
    children,
    className,
  }: {
    field: SortField;
    children: ReactNode;
    className?: string;
  }) => (
    <TableHead
      className={cn("cursor-pointer select-none transition-colors hover:bg-muted/60", className)}
      onClick={() => handleSort(field)}
    >
      <span className="inline-flex items-center gap-1.5">
        {children}
        <SortIcon field={field} />
      </span>
    </TableHead>
  );

  return (
    <div className="relative min-h-screen bg-background">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-texture" />

      <header className="pr-header sticky top-0 z-50 border-b border-white/10">
        <div className="container py-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex items-start gap-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onReset}
                  className="mt-1 gap-1.5 rounded-xl border border-white/10 bg-white/[0.08] px-3 text-white/[0.85] hover:bg-white/[0.14] hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Novo Upload</span>
                </Button>

                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-4">
                    <img src={logoSeed} alt="SEED" className="h-8 brightness-0 invert opacity-95 sm:h-9" />
                    <div className="hidden h-7 w-px bg-white/20 sm:block" />
                    <img src={logoUtgi} alt="UTGI" className="hidden h-7 brightness-0 invert opacity-90 sm:block" />
                  </div>

                  <div>
                    <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                      Painel de Processos
                    </h1>
                    <p className="mt-1 max-w-2xl text-sm leading-relaxed text-white/[0.72]">
                      Visão institucional com filtros globais por NRE e técnico, mantendo foco em atraso, tramitação e organização dos protocolos.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <HeaderPill>
                  <div className="flex items-center gap-2.5 text-sm">
                    <FileSpreadsheet className="h-4 w-4 text-white/70" />
                    <div className="leading-tight">
                      <p className="text-[11px] uppercase tracking-[0.18em] text-white/60">Base carregada</p>
                      <p className="font-semibold text-white">{data.length.toLocaleString("pt-BR")} processos</p>
                    </div>
                  </div>
                </HeaderPill>

                <HeaderPill>
                  <div className="flex items-center gap-2.5 text-sm">
                    <Filter className="h-4 w-4 text-white/70" />
                    <div className="leading-tight">
                      <p className="text-[11px] uppercase tracking-[0.18em] text-white/60">Visualização atual</p>
                      <p className="font-semibold text-white">
                        {filteredRecords.length.toLocaleString("pt-BR")} de {data.length.toLocaleString("pt-BR")}
                      </p>
                    </div>
                  </div>
                </HeaderPill>
              </div>
            </div>

            <div className="grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)_240px]">
              <Popover open={isNrePopoverOpen} onOpenChange={setIsNrePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    className="h-auto min-h-11 justify-between rounded-2xl border border-white/[0.16] bg-white/10 px-4 py-3 text-white shadow-sm hover:bg-white/[0.16]"
                  >
                    <div className="flex items-center gap-3 text-left">
                      <div className="rounded-xl bg-white/[0.12] p-2">
                        <Building2 className="h-4 w-4 text-white" />
                      </div>
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.18em] text-white/60">Filtro NRE</p>
                        <p className="text-sm font-semibold text-white">
                          {selectedNreSiglas.length > 0 ? `${selectedNreSiglas.length} sigla(s) selecionada(s)` : "Todos os NREs"}
                        </p>
                      </div>
                    </div>
                    <ChevronsUpDown className="h-4 w-4 text-white/60" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-[min(92vw,420px)] rounded-3xl border-border/70 bg-card/[0.97] p-0 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-border/60 px-4 py-4">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Filtrar por NRE</p>
                      <p className="text-xs text-muted-foreground">Seleção múltipla por sigla com reflexo em KPIs, gráficos e tabela.</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedNreSiglas([])}
                      className="rounded-xl text-xs text-muted-foreground hover:text-foreground"
                      disabled={selectedNreSiglas.length === 0}
                    >
                      Limpar
                    </Button>
                  </div>

                  <div className="max-h-80 space-y-1 overflow-y-auto p-2.5">
                    {nreOptions.map((option) => {
                      const isChecked = selectedNreSiglas.includes(option.sigla);

                      return (
                        <button
                          key={option.sigla}
                          onClick={() => toggleNreFilter(option.sigla)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors",
                            isChecked ? "bg-primary/10 text-primary" : "hover:bg-muted/70",
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                              isChecked
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-primary/40 bg-background text-transparent",
                            )}
                          >
                            {isChecked && <Check className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-display text-sm font-semibold">{option.sigla}</span>
                              <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px]">
                                {option.count}
                              </Badge>
                            </div>
                            <p className="truncate text-xs text-muted-foreground">{option.nre}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>

              <HeaderPill>
                <div className="flex w-full items-center gap-3">
                  <div className="rounded-xl bg-white/[0.12] p-2">
                    <Users className="h-4 w-4 text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="text-[11px] uppercase tracking-[0.18em] text-white/60">Visualização por Técnico</p>
                    <Select value={selectedTechnician} onValueChange={setSelectedTechnician} disabled={technicianOptions.length === 0}>
                      <SelectTrigger className="mt-1 h-9 rounded-xl border-white/[0.12] bg-white/[0.08] text-sm text-white ring-offset-transparent focus:ring-white/30">
                        <SelectValue placeholder="Modo global" />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-border/70 bg-popover/[0.98]">
                        <SelectItem value={ALL_TECHNICIANS}>Modo global</SelectItem>
                        {technicianOptions.map((technician) => (
                          <SelectItem key={technician} value={technician}>
                            {technician}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </HeaderPill>

              <HeaderPill>
                <div className="flex w-full items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-white/[0.12] p-2">
                      {isDark ? <MoonStar className="h-4 w-4 text-white" /> : <Sun className="h-4 w-4 text-white" />}
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.18em] text-white/60">Tema</p>
                      <p className="text-sm font-semibold text-white">{theme === "dark" ? "Modo escuro" : "Modo claro"}</p>
                    </div>
                  </div>
                  <Switch checked={isDark} onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")} />
                </div>
              </HeaderPill>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.12] bg-white/[0.08] px-4 py-3 text-sm text-white/90 backdrop-blur-md">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">Filtros ativos</span>

              {selectedTechnician !== ALL_TECHNICIANS && (
                <Badge className="rounded-full border border-white/[0.14] bg-white/[0.14] px-3 py-1 text-white hover:bg-white/[0.14]">
                  Técnico: {selectedTechnician}
                </Badge>
              )}

              {selectedNreSiglas.map((sigla) => (
                <Badge
                  key={sigla}
                  className="rounded-full border border-white/[0.14] bg-white/[0.14] px-3 py-1 text-white hover:bg-white/[0.14]"
                >
                  NRE: {sigla}
                </Badge>
              ))}

              {!hasGlobalFilters && <span className="text-white/70">Sem filtros globais ativos.</span>}

              {hasGlobalFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearGlobalFilters}
                  className="ml-auto h-8 rounded-full px-3 text-white/80 hover:bg-white/[0.12] hover:text-white"
                >
                  Limpar filtros
                  <X className="ml-1 h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>
        <div className="pr-header-bar" />
      </header>

      <main className="container space-y-6 py-8">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Processos em exibição"
            value={filteredRecords.length.toLocaleString("pt-BR")}
            helper={hasGlobalFilters ? "base filtrada pelos critérios atuais" : "total de processos carregados"}
            icon={BarChart3}
            tone="blue"
          />
          <StatCard
            label="Estoque ativo"
            value={ativos.length.toLocaleString("pt-BR")}
            helper="processos em tramitação"
            icon={Clock}
            tone="amber"
          />
          <StatCard
            label="Em atraso"
            value={atrasados.length.toLocaleString("pt-BR")}
            helper={`${percentAtraso.toFixed(1)}% do estoque ativo`}
            icon={AlertTriangle}
            tone="red"
          />
          <StatCard
            label="Maior atraso"
            value={maiorAtraso.toLocaleString("pt-BR")}
            helper="dias úteis acumulados"
            icon={TrendingUp}
            tone="green"
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[1.8fr_1fr]">
          <div className="glass-card-elevated rounded-3xl p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-foreground">Top 5 Assuntos</h2>
                <p className="mt-1 text-sm text-muted-foreground">Distribuição dos assuntos mais recorrentes na visualização atual.</p>
              </div>
              <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
                {ativos.length.toLocaleString("pt-BR")} ativos
              </Badge>
            </div>

            {topAssuntosData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={topAssuntosData} layout="vertical" margin={{ left: 8, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={chartGridColor} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: chartAxisColor }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={185}
                    tick={{ fontSize: 11, fill: chartAxisColor }}
                  />
                  <Tooltip formatter={(value: number) => [value, "Processos"]} contentStyle={tooltipContentStyle} />
                  <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={22}>
                    {topAssuntosData.map((_, index) => (
                      <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-[280px] items-center justify-center rounded-2xl bg-muted/[0.35] text-sm text-muted-foreground">
                Sem dados disponíveis para os filtros atuais.
              </div>
            )}
          </div>

          <div className="glass-card-elevated rounded-3xl p-5 sm:p-6">
            <div className="mb-4">
              <h2 className="font-display text-base font-semibold text-foreground">Status Geral</h2>
              <p className="mt-1 text-sm text-muted-foreground">Comparativo entre estoque ativo e processos encerrados.</p>
            </div>

            {statusData.length > 0 ? (
              <div className="flex flex-col items-center">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={statusData}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={84}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {statusData.map((entry, index) => (
                        <Cell key={index} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number) => [value, "Processos"]} contentStyle={tooltipContentStyle} />
                  </PieChart>
                </ResponsiveContainer>

                <div className="mt-3 grid w-full gap-2">
                  {statusData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between rounded-2xl bg-muted/[0.35] px-3 py-2.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: item.fill }} />
                        <span className="text-muted-foreground">{item.name}</span>
                      </div>
                      <span className="font-semibold text-foreground">{item.value.toLocaleString("pt-BR")}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-[280px] items-center justify-center rounded-2xl bg-muted/[0.35] text-sm text-muted-foreground">
                Sem dados disponíveis para os filtros atuais.
              </div>
            )}
          </div>
        </div>

        {atrasoPorSetor.length > 0 && (
          <div className="glass-card-elevated rounded-3xl p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <div className="rounded-xl bg-primary/10 p-2">
                <MapPin className="h-4 w-4 text-primary" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-foreground">Atrasos por Setor</h2>
                <p className="mt-1 text-sm text-muted-foreground">Concentração dos protocolos em atraso por local atual.</p>
              </div>
            </div>

            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={atrasoPorSetor} margin={{ bottom: 54, left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                <XAxis
                  dataKey="name"
                  angle={-35}
                  textAnchor="end"
                  tick={{ fontSize: 10, fill: chartAxisColor }}
                  height={72}
                />
                <YAxis tick={{ fontSize: 11, fill: chartAxisColor }} />
                <Tooltip formatter={(value: number) => [value, "Em atraso"]} contentStyle={tooltipContentStyle} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={30}>
                  {atrasoPorSetor.map((_, index) => (
                    <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="glass-card-elevated overflow-hidden rounded-3xl">
          <div className="border-b border-border/60 p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl bg-destructive/10 p-2">
                    <AlertTriangle className="h-4 w-4 text-destructive" />
                  </div>
                  <h2 className="font-display text-base font-semibold text-foreground">Protocolos em Atraso</h2>
                  <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
                    {filteredAtrasados.length.toLocaleString("pt-BR")}
                  </Badge>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Processos ativos com mais de 3 dias úteis desde o último envio.
                </p>
                {hasGlobalFilters && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Visão aplicada para{" "}
                    {selectedTechnician !== ALL_TECHNICIANS ? `técnico ${selectedTechnician}` : "todos os técnicos"}
                    {selectedNreSiglas.length > 0 && `, NRE ${selectedNreSiglas.map((sigla) => getNreName(sigla)).join(", ")}`}.
                  </p>
                )}
              </div>

              <div className="relative w-full lg:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Pesquisar protocolo, assunto, interessado..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-11 rounded-2xl border-border/70 bg-muted/[0.35] pl-10"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            {filteredAtrasados.length === 0 ? (
              <div className="px-4 py-16 text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted/[0.45]">
                  {(search || hasGlobalFilters) ? (
                    <Search className="h-6 w-6 text-muted-foreground" />
                  ) : (
                    <AlertTriangle className="h-6 w-6 text-primary" />
                  )}
                </div>
                <p className="font-medium text-foreground">
                  {search || hasGlobalFilters ? "Nenhum resultado encontrado" : "Nenhum protocolo em atraso"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {search || hasGlobalFilters
                    ? "Ajuste a pesquisa ou revise os filtros ativos."
                    : "Todos os processos filtrados estão em dia."}
                </p>
              </div>
            ) : (
              <Table className="w-full">
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <SortableHead field="protocolo">Protocolo</SortableHead>
                    <SortableHead field="dataEnvio" className="hidden text-center sm:table-cell">
                      Último Envio
                    </SortableHead>
                    <SortableHead field="diasAtraso" className="text-center">
                      Atraso
                    </SortableHead>
                    <TableHead className="hidden text-center lg:table-cell">Setor</TableHead>
                    <TableHead className="hidden text-center xl:table-cell">NRE</TableHead>
                    <TableHead className="hidden xl:table-cell">Interessado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedData.map((record, index) => {
                    const severity = getSeverity(record.diasAtraso);

                    return (
                      <TableRow key={`${record.protocolo}-${index}`} className="transition-colors hover:bg-muted/30">
                        <TableCell className="px-3 py-3 font-mono text-sm">
                          <a
                            href={buildProtocolUrl(record.protocolo)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-primary transition-colors hover:text-primary/80 hover:underline"
                          >
                            {record.protocolo}
                          </a>
                        </TableCell>
                        <TableCell className="hidden px-3 py-3 text-center text-sm text-muted-foreground sm:table-cell">
                          {record.dataEnvio || "—"}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-center">
                          <Badge className={cn("border text-xs font-bold", severity.className)}>
                            {record.diasAtraso} dias
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden px-4 py-3 text-center text-sm text-muted-foreground lg:table-cell">
                          {record.localLabel}
                        </TableCell>
                        <TableCell className="hidden px-4 py-3 text-center text-sm text-muted-foreground xl:table-cell">
                          {record.nreSigla ?? "—"}
                        </TableCell>
                        <TableCell className="hidden min-w-[250px] whitespace-normal break-words px-4 py-3 text-sm text-muted-foreground xl:table-cell">
                          {formatInteressado(record.interessado)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-col gap-3 border-t border-border/60 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Mostrando {((page - 1) * ITEMS_PER_PAGE) + 1}
                {"–"}
                {Math.min(page * ITEMS_PER_PAGE, filteredAtrasados.length)} de {filteredAtrasados.length} protocolos em atraso
              </p>

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page === 1}
                  className="h-9 rounded-xl px-3 text-xs"
                >
                  Anterior
                </Button>

                {getPageNumbers(page, totalPages).map((item, index) =>
                  item === "ellipsis" ? (
                    <span key={`ellipsis-${index}`} className="px-1.5 text-xs text-muted-foreground">
                      ...
                    </span>
                  ) : (
                    <Button
                      key={item}
                      variant={page === item ? "default" : "ghost"}
                      size="sm"
                      onClick={() => setPage(item)}
                      className="h-9 w-9 rounded-xl p-0 text-xs"
                    >
                      {item}
                    </Button>
                  ),
                )}

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  disabled={page === totalPages}
                  className="h-9 rounded-xl px-3 text-xs"
                >
                  Próximo
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default DashboardView;
