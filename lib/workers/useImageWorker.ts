import { useEffect, useRef, useState } from "react";
import type { ProcessImageRequest, ProcessImageResponse } from "./types";

export function useImageWorker() {
  const workerRef = useRef<Worker | null>(null);
  const [ready, setReady] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    const w = new Worker("/workers/imageProcessor.js");
    workerRef.current = w;
    w.onmessage = (e: MessageEvent<any>) => {
      if (e.data?.type === "WORKER_READY") setReady(true);
    };
    return () => {
      w.terminate();
      workerRef.current = null;
    };
  }, []);

  const processImage = (imageData: ImageData, k: number) =>
    new Promise<ProcessImageResponse>((resolve, reject) => {
      const w = workerRef.current;
      if (!w) return reject(new Error("Worker not initialized"));
      setIsProcessing(true);
      setLastError(null);
      const onMessage = (e: MessageEvent<any>) => {
        if (e.data?.type === "PROCESS_DONE") {
          w.removeEventListener("message", onMessage as any);
          setIsProcessing(false);
          resolve(e.data);
        } else if (e.data?.type === "PROCESS_ERROR") {
          w.removeEventListener("message", onMessage as any);
          setIsProcessing(false);
          setLastError(e.data?.error ?? "Worker error");
          reject(new Error(e.data?.error ?? "Worker error"));
        }
      };
      w.addEventListener("message", onMessage as any);
      const msg: ProcessImageRequest = { type: "PROCESS_IMAGE", payload: { imageData, k } };
      w.postMessage(msg);
    });

  return { ready, processImage, isProcessing, lastError };
}