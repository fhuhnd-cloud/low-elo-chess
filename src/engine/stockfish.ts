import { Chess } from 'chess.js';
import type { EngineAnalysis, EngineLine } from '../types/chess';
import { fallbackAnalyzePosition } from './fallbackEvaluator';

export interface AnalyzeOptions {
  depth?: number;
  movetime?: number;
  multiPv?: number;
}

interface PendingSearch {
  id: number;
  fen: string;
  multiPv: number;
  depth: number;
  turnSign: 1 | -1;
  linesByPv: Map<number, EngineLine>;
  maxDepthSeen: number;
  resolve: (result: EngineAnalysis) => void;
  timer?: ReturnType<typeof setTimeout>;
  cancelled: boolean;
}

function uciLineToSan(fen: string, pvUci: string[]): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pvUci.slice(0, 6)) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined;
    try {
      const m = chess.move({ from, to, promotion });
      if (!m) break;
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private isReady = false;
  private initFailed = false;
  private activeSearch: PendingSearch | null = null;
  private nextSearchId = 1;
  private lastMultiPv = 0;
  private queue: Array<() => Promise<void>> = [];
  private processingQueue = false;
  private onReadyResolvers: Array<() => void> = [];

  public get status(): 'idle' | 'ready' | 'fallback' {
    if (this.initFailed) return 'fallback';
    if (this.isReady) return 'ready';
    return 'idle';
  }

  public init(): Promise<boolean> {
    if (this.readyPromise) return this.readyPromise;
    if (typeof Worker === 'undefined' || typeof window === 'undefined') {
      this.initFailed = true;
      this.readyPromise = Promise.resolve(false);
      return this.readyPromise;
    }

    this.readyPromise = new Promise<boolean>((resolve) => {
      const initTimeout = setTimeout(() => {
        if (!this.isReady) {
          this.initFailed = true;
          this.worker?.terminate();
          this.worker = null;
          resolve(false);
        }
      }, 8000);

      try {
        const workerUrl = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`;
        const worker = new Worker(workerUrl);
        this.worker = worker;

        worker.onmessage = (ev: MessageEvent) => {
          const raw = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
          for (const line of raw.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            this.handleLine(trimmed, initTimeout, resolve);
          }
        };

        worker.onerror = () => {
          clearTimeout(initTimeout);
          this.initFailed = true;
          this.isReady = false;
          this.worker?.terminate();
          this.worker = null;
          if (this.activeSearch) {
            const fallback = fallbackAnalyzePosition(this.activeSearch.fen, this.activeSearch.multiPv, 2);
            this.finishActiveSearch(fallback);
          }
          resolve(false);
        };

        worker.postMessage('uci');
      } catch {
        clearTimeout(initTimeout);
        this.initFailed = true;
        resolve(false);
      }
    });

    return this.readyPromise;
  }

  private handleLine(
    line: string,
    initTimeout: ReturnType<typeof setTimeout>,
    initResolve: (ok: boolean) => void
  ): void {
    if (line === 'uciok') {
      this.worker?.postMessage('setoption name Hash value 16');
      this.worker?.postMessage('setoption name MultiPV value 3');
      this.lastMultiPv = 3;
      this.worker?.postMessage('isready');
      return;
    }

    if (line === 'readyok') {
      if (!this.isReady) {
        clearTimeout(initTimeout);
        this.isReady = true;
        initResolve(true);
      }
      const resolvers = this.onReadyResolvers.splice(0);
      for (const fn of resolvers) fn();
      return;
    }

    const search = this.activeSearch;
    if (!search) return;

    if (line.startsWith('info ')) {
      if (line.includes('lowerbound') || line.includes('upperbound')) return;
      const pvMatch = line.match(/\bpv (.+)$/);
      if (!pvMatch) return;
      const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);
      if (pvUci.length === 0) return;

      const depthMatch = line.match(/\bdepth (\d+)/);
      const mpvMatch = line.match(/\bmultipv (\d+)/);
      const scoreCpMatch = line.match(/\bscore cp (-?\d+)/);
      const scoreMateMatch = line.match(/\bscore mate (-?\d+)/);

      const depth = depthMatch ? Number(depthMatch[1]) : 0;
      const multipv = mpvMatch ? Number(mpvMatch[1]) : 1;

      if (depth < search.maxDepthSeen - 2 && search.linesByPv.has(multipv)) {
        return;
      }
      if (depth > search.maxDepthSeen) {
        search.maxDepthSeen = depth;
      }

      let cpWhite = 0;
      let mateWhite: number | null = null;
      if (scoreMateMatch) {
        const rawMate = Number(scoreMateMatch[1]);
        // Normalize from side-to-move to White's perspective
        mateWhite = search.turnSign === 1 ? rawMate : -rawMate;
        cpWhite = mateWhite > 0 ? 10000 - mateWhite * 10 : -10000 + Math.abs(mateWhite) * 10;
      } else if (scoreCpMatch) {
        const rawCp = Number(scoreCpMatch[1]);
        // Normalize from side-to-move to White's perspective
        cpWhite = search.turnSign === 1 ? rawCp : -rawCp;
      }

      const firstUci = pvUci[0];
      if (firstUci.length < 4) return;
      const pvSan = uciLineToSan(search.fen, pvUci);
      if (pvSan.length === 0) return;

      search.linesByPv.set(multipv, {
        multipv,
        uci: firstUci,
        san: pvSan[0],
        from: firstUci.slice(0, 2),
        to: firstUci.slice(2, 4),
        promotion: firstUci.length > 4 ? firstUci.slice(4, 5) : undefined,
        cp: cpWhite,
        mate: mateWhite,
        pvUci,
        pvSan,
        depth,
      });
      return;
    }

    if (line.startsWith('bestmove ')) {
      const sortedLines = Array.from(search.linesByPv.values()).sort((a, b) => a.multipv - b.multipv);
      if (sortedLines.length === 0) {
        this.finishActiveSearch(fallbackAnalyzePosition(search.fen, search.multiPv, 2));
      } else {
        this.finishActiveSearch({
          fen: search.fen,
          lines: sortedLines,
          depth: search.maxDepthSeen || search.depth,
          source: 'stockfish',
        });
      }
    }
  }

  private finishActiveSearch(result: EngineAnalysis): void {
    const search = this.activeSearch;
    if (!search) return;
    if (search.timer) clearTimeout(search.timer);
    this.activeSearch = null;
    search.resolve(result);
  }

  private enqueue(task: () => Promise<void>): void {
    this.queue.push(task);
    if (!this.processingQueue) {
      this.drainQueue();
    }
  }

  private async drainQueue(): Promise<void> {
    this.processingQueue = true;
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      await next();
    }
    this.processingQueue = false;
  }

  public async analyzePosition(fen: string, options: AnalyzeOptions = {}): Promise<EngineAnalysis> {
    const multiPv = options.multiPv ?? 3;
    const depth = options.depth ?? 11;

    // Handle terminal positions immediately without spinning Stockfish
    const checkChess = new Chess(fen);
    if (checkChess.isGameOver()) {
      return {
        fen,
        lines: [],
        depth: 0,
        source: this.isReady ? 'stockfish' : 'fallback',
      };
    }

    const ready = await this.init();
    if (!ready || !this.worker) {
      return fallbackAnalyzePosition(fen, multiPv, 2);
    }

    return new Promise<EngineAnalysis>((resolve) => {
      this.enqueue(
        () =>
          new Promise<void>((done) => {
            if (!this.worker || this.initFailed) {
              resolve(fallbackAnalyzePosition(fen, multiPv, 2));
              done();
              return;
            }

            const turnSign: 1 | -1 = checkChess.turn() === 'w' ? 1 : -1;
            const id = this.nextSearchId++;

            const search: PendingSearch = {
              id,
              fen,
              multiPv,
              depth,
              turnSign,
              linesByPv: new Map(),
              maxDepthSeen: 0,
              cancelled: false,
              resolve: (res) => {
                resolve(res);
                done();
              },
            };

            // Safety timeout so UI never hangs
            const timeoutMs = (options.movetime ?? 2200) + 1800;
            search.timer = setTimeout(() => {
              if (this.activeSearch?.id === id) {
                this.worker?.postMessage('stop');
                setTimeout(() => {
                  if (this.activeSearch?.id === id) {
                    const sorted = Array.from(search.linesByPv.values()).sort((a, b) => a.multipv - b.multipv);
                    this.finishActiveSearch(
                      sorted.length > 0
                        ? { fen, lines: sorted, depth: search.maxDepthSeen || depth, source: 'stockfish' }
                        : fallbackAnalyzePosition(fen, multiPv, 2)
                    );
                  }
                }, 250);
              }
            }, timeoutMs);

            this.activeSearch = search;

            if (this.lastMultiPv !== multiPv) {
              this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
              this.lastMultiPv = multiPv;
            }
            this.worker.postMessage(`position fen ${fen}`);
            if (options.movetime) {
              this.worker.postMessage(`go movetime ${options.movetime}`);
            } else {
              this.worker.postMessage(`go depth ${depth}`);
            }
          })
      );
    });
  }

  /**
   * Evaluates a specific position resulting after a move using a quick single-PV search.
   */
  public async evaluateAfterMove(fenAfter: string, depth = 10): Promise<{ cpWhite: number; mateWhite: number | null; bestLine: EngineLine | null; source: 'stockfish' | 'fallback' }> {
    const chess = new Chess(fenAfter);
    if (chess.isCheckmate()) {
      // Side to move is checkmated -> previous mover wins
      const mateWhite = chess.turn() === 'w' ? -1 : 1;
      return {
        cpWhite: mateWhite > 0 ? 10000 : -10000,
        mateWhite,
        bestLine: null,
        source: this.isReady ? 'stockfish' : 'fallback',
      };
    }
    if (chess.isDraw() || chess.isStalemate()) {
      return { cpWhite: 0, mateWhite: null, bestLine: null, source: this.isReady ? 'stockfish' : 'fallback' };
    }

    const analysis = await this.analyzePosition(fenAfter, { multiPv: 1, depth });
    const top = analysis.lines[0] ?? null;
    return {
      cpWhite: top ? top.cp : 0,
      mateWhite: top ? top.mate : null,
      bestLine: top,
      source: analysis.source,
    };
  }

  public terminate(): void {
    if (this.activeSearch?.timer) clearTimeout(this.activeSearch.timer);
    this.activeSearch = null;
    this.worker?.terminate();
    this.worker = null;
    this.isReady = false;
    this.readyPromise = null;
  }
}

let singletonEngine: StockfishEngine | null = null;

export function getStockfishEngine(): StockfishEngine {
  if (!singletonEngine) {
    singletonEngine = new StockfishEngine();
  }
  return singletonEngine;
}
