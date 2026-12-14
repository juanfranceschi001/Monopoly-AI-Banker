
import React, { useState, useRef, useEffect } from 'react';
import { Camera, ImageUp, Loader2, X } from 'lucide-react';
import { analyzeBlackjackHand, analyzeFlipHand, analyzeMonopolyImage } from '../services/geminiService';
import { BlackjackScanResult, FlipScanResult, ScanResult } from '../types';

type ScannerProps =
  | { kind?: 'banker'; onScanComplete: (result: ScanResult) => void; onClose: () => void }
  | { kind: 'flip'; onScanComplete: (result: FlipScanResult) => void; onClose: () => void }
  | { kind: 'blackjack'; onScanComplete: (result: BlackjackScanResult) => void; onClose: () => void };

// Camera photos can be 8-15MB at full resolution -- base64-encoding,
// uploading, and having Gemini process that is slow and unnecessary for
// reading bills/cards. Downscale to a reasonable size first.
const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.85;

const resizeImageToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > height && width > MAX_DIMENSION) {
        height = Math.round((height * MAX_DIMENSION) / width);
        width = MAX_DIMENSION;
      } else if (height > MAX_DIMENSION) {
        width = Math.round((width * MAX_DIMENSION) / height);
        height = MAX_DIMENSION;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1]);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load photo for resizing'));
    };
    img.src = objectUrl;
  });
};

/** Grabs the current video frame, scaled down like uploaded photos. */
const frameToBase64 = (video: HTMLVideoElement): string => {
  let width = video.videoWidth;
  let height = video.videoHeight;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  width = Math.round(width * scale);
  height = Math.round(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(video, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1];
};

const Scanner: React.FC<ScannerProps> = (props) => {
  const { onClose } = props;
  const isCards = props.kind === 'flip' || props.kind === 'blackjack';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 'starting' -> 'live' when the in-app camera works; 'unavailable' falls
  // back to the system photo picker (e.g. camera permission not granted yet).
  const [camera, setCamera] = useState<'starting' | 'live' | 'unavailable'>('starting');
  const [frozenFrame, setFrozenFrame] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Bumped on every camera start and on close: a camera request that
  // finishes after a newer one (or after the scanner closed) shuts itself
  // off instead of staying on in the background.
  const cameraRequestRef = useRef(0);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  };

  const startCamera = async () => {
    const request = ++cameraRequestRef.current;
    setCamera('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('unavailable');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (request !== cameraRequestRef.current) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCamera('live');
    } catch (e) {
      if (request !== cameraRequestRef.current) return;
      console.warn('Scanner: in-app camera unavailable, using photo picker.', e);
      setCamera('unavailable');
    }
  };

  // Open the camera straight away; always release it when the scanner closes.
  useEffect(() => {
    startCamera();
    return () => {
      cameraRequestRef.current++;
      stopCamera();
    };
  }, []);

  const analyze = async (base64String: string) => {
    setLoading(true);
    setError(null);
    try {
      console.log("Scanner: image base64 length=" + base64String.length);
      if (props.kind === 'flip') {
        const result = await analyzeFlipHand(base64String);
        console.log("Scanner: flip result=" + JSON.stringify(result));
        props.onScanComplete(result);
      } else if (props.kind === 'blackjack') {
        const result = await analyzeBlackjackHand(base64String);
        console.log("Scanner: blackjack result=" + JSON.stringify(result));
        props.onScanComplete(result);
      } else {
        const result = await analyzeMonopolyImage(base64String);
        console.log("Scanner: result=" + JSON.stringify(result));
        props.onScanComplete(result);
      }
    } catch (e) {
      console.error("Scanner: analysis failed.", e);
      const message = e instanceof Error ? e.message : "";
      setError(
        message.includes("busy right now")
          ? message
          : "Couldn't read that photo. Try again with the cards or bills flat and well lit."
      );
      setLoading(false);
      setFrozenFrame(null);
      if (camera === 'live' && !streamRef.current) startCamera();
    }
  };

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const base64 = frameToBase64(video);
    setFrozenFrame('data:image/jpeg;base64,' + base64);
    stopCamera();
    analyze(base64);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      console.warn("Scanner: no file returned from the picker/camera.");
      setError("No photo was selected. Please try again.");
      return;
    }
    stopCamera();
    try {
      await analyze(await resizeImageToBase64(file));
    } catch (e) {
      setError("Couldn't open that photo. Please try another one.");
      setLoading(false);
    }
  };

  const title = isCards ? 'AI Card Scanner' : 'AI Asset Scanner';
  const hint = isCards
    ? "Fit this hand's face-up cards in the frame"
    : 'Fit your money and property cards in the frame';

  const fileInput = (
    <input
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      ref={fileInputRef}
      onChange={handleFileChange}
    />
  );

  const errorBox = error && (
    <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm flex items-center gap-2 text-left">
      <X className="w-4 h-4 shrink-0" />
      {error}
    </div>
  );

  // Fallback: no in-app camera, so use the system photo picker as before.
  if (camera === 'unavailable') {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4">
        <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl p-6 text-center">
          <h2 className="text-2xl font-bold mb-2">{title}</h2>
          <p className="text-slate-500 mb-6">{hint}, then take a photo. You can fix anything before saving.</p>
          {loading ? (
            <div className="flex flex-col items-center py-12">
              <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-4" />
              <p className="font-medium animate-pulse">Reading your photo...</p>
            </div>
          ) : (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex flex-col items-center justify-center p-8 border-2 border-dashed border-slate-300 rounded-xl hover:border-blue-500 hover:bg-blue-50 transition-all"
            >
              <Camera className="w-8 h-8 mb-2 text-slate-500" />
              <span className="text-sm font-semibold">Take or choose a photo</span>
            </button>
          )}
          {fileInput}
          {errorBox && <div className="mt-4">{errorBox}</div>}
          {!loading && (
            <button onClick={onClose} className="mt-8 text-slate-400 hover:text-slate-600 font-medium transition-colors">
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  }

  // In-app camera: live viewfinder with one shutter button.
  // z-[80] keeps this above every other modal (z-60/70): the card-flip
  // round sheet opens the scanner on top of itself.
  return (
    <div className="fixed inset-0 z-[80] bg-black flex flex-col">
      <div className="flex items-center justify-between p-4 text-white">
        <button
          onClick={() => { stopCamera(); onClose(); }}
          disabled={loading}
          aria-label="Close scanner"
          className="p-2 rounded-full bg-white/15 disabled:opacity-30"
        >
          <X className="w-6 h-6" />
        </button>
        <span className="font-black uppercase tracking-wider text-sm">{title}</span>
        <span className="w-10" />
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-contain ${frozenFrame ? 'hidden' : ''}`}
        />
        {frozenFrame && <img src={frozenFrame} alt="" className="absolute inset-0 w-full h-full object-contain" />}
        {camera === 'starting' && !frozenFrame && (
          <div className="absolute inset-0 flex items-center justify-center text-white/70">
            <Loader2 className="w-10 h-10 animate-spin" />
          </div>
        )}
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 text-white">
            <Loader2 className="w-12 h-12 animate-spin mb-3" />
            <p className="font-bold animate-pulse">Reading your photo...</p>
          </div>
        )}
        {!loading && camera === 'live' && (
          <p className="absolute top-3 inset-x-0 text-center text-white text-sm font-bold drop-shadow">{hint}</p>
        )}
      </div>

      <div className="p-5 pb-8 flex flex-col items-center gap-4 bg-black">
        {errorBox && <div className="w-full max-w-md">{errorBox}</div>}
        <button
          onClick={takePhoto}
          disabled={loading || camera !== 'live'}
          aria-label="Take photo"
          className="w-20 h-20 rounded-full bg-white border-[6px] border-white/40 bg-clip-padding active:scale-95 transition-transform disabled:opacity-40"
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className="flex items-center gap-2 text-white/70 text-sm font-semibold disabled:opacity-30"
        >
          <ImageUp className="w-4 h-4" /> Upload a photo instead
        </button>
        {fileInput}
      </div>
    </div>
  );
};

export default Scanner;
