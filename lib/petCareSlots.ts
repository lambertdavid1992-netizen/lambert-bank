import type { CSSProperties } from "react";
import { petCollectionCardFrameKey } from "@/lib/petCollectionMedia";

// Inner outline of the four button slots on each card frame.
const SLOTS: Record<string, CSSProperties[]> = {
  "nature": [
    { left: "5.99%", top: "83.89%", width: "18.75%", height: "8.79%", clipPath: "polygon(20.8% 0.0%, 86.1% 0.0%, 100.0% 22.2%, 100.0% 73.3%, 83.3% 100.0%, 23.6% 100.0%, 0.0% 62.2%, 0.0% 33.3%)", "--safe-l": "15.4cqw", "--safe-r": "8.5cqw" } as CSSProperties,
    { left: "25.52%", top: "83.50%", width: "17.84%", height: "8.98%", clipPath: "polygon(13.9% 0.0%, 81.0% 0.0%, 100.0% 28.3%, 100.0% 75.0%, 83.2% 100.0%, 14.6% 100.0%, 0.0% 78.3%, 0.0% 20.7%)", "--safe-l": "5.7cqw", "--safe-r": "10.8cqw" } as CSSProperties,
    { left: "56.51%", top: "83.50%", width: "17.84%", height: "8.98%", clipPath: "polygon(19.0% 0.0%, 86.1% 0.0%, 100.0% 20.7%, 100.0% 78.3%, 85.4% 100.0%, 16.8% 100.0%, 0.0% 75.0%, 0.0% 28.3%)", "--safe-l": "10.8cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "75.13%", top: "83.89%", width: "18.75%", height: "8.79%", clipPath: "polygon(13.9% 0.0%, 79.2% 0.0%, 100.0% 33.3%, 100.0% 62.2%, 76.4% 100.0%, 16.7% 100.0%, 0.0% 73.3%, 0.0% 22.2%)", "--safe-l": "8.5cqw", "--safe-r": "15.4cqw" } as CSSProperties,
  ],
  "aqua": [
    { left: "4.30%", top: "85.16%", width: "19.01%", height: "8.50%", clipPath: "polygon(24.7% 0.0%, 87.0% 0.0%, 100.0% 21.8%, 100.0% 75.9%, 85.6% 100.0%, 26.0% 100.0%, 0.0% 56.3%, 0.0% 41.4%)", "--safe-l": "18.0cqw", "--safe-r": "6.4cqw" } as CSSProperties,
    { left: "26.04%", top: "85.16%", width: "18.75%", height: "8.50%", clipPath: "polygon(12.5% 0.0%, 74.3% 0.0%, 100.0% 42.5%, 100.0% 56.3%, 73.6% 100.0%, 13.9% 100.0%, 0.0% 77.0%, 0.0% 20.7%)", "--safe-l": "5.7cqw", "--safe-r": "18.9cqw" } as CSSProperties,
    { left: "55.08%", top: "85.16%", width: "18.75%", height: "8.50%", clipPath: "polygon(25.7% 0.0%, 87.5% 0.0%, 100.0% 20.7%, 100.0% 77.0%, 86.1% 100.0%, 26.4% 100.0%, 0.0% 56.3%, 0.0% 42.5%)", "--safe-l": "18.9cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "76.56%", top: "85.16%", width: "19.01%", height: "8.50%", clipPath: "polygon(13.0% 0.0%, 75.3% 0.0%, 100.0% 41.4%, 100.0% 56.3%, 74.0% 100.0%, 14.4% 100.0%, 0.0% 75.9%, 0.0% 21.8%)", "--safe-l": "6.4cqw", "--safe-r": "18.0cqw" } as CSSProperties,
  ],
  "shadow": [
    { left: "3.12%", top: "83.98%", width: "17.84%", height: "8.50%", clipPath: "polygon(19.7% 0.0%, 91.2% 0.0%, 100.0% 13.8%, 100.0% 77.0%, 85.4% 100.0%, 24.1% 100.0%, 0.0% 62.1%, 0.0% 31.0%)", "--safe-l": "15.2cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "23.18%", top: "83.98%", width: "17.58%", height: "8.50%", clipPath: "polygon(6.7% 0.0%, 80.7% 0.0%, 100.0% 29.9%, 100.0% 75.9%, 84.4% 100.0%, 14.8% 100.0%, 0.0% 77.0%, 0.0% 10.3%)", "--safe-l": "5.7cqw", "--safe-r": "11.7cqw" } as CSSProperties,
    { left: "59.11%", top: "83.98%", width: "17.58%", height: "8.50%", clipPath: "polygon(19.3% 0.0%, 93.3% 0.0%, 100.0% 10.3%, 100.0% 77.0%, 85.2% 100.0%, 15.6% 100.0%, 0.0% 75.9%, 0.0% 29.9%)", "--safe-l": "11.7cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "78.91%", top: "83.98%", width: "17.84%", height: "8.50%", clipPath: "polygon(8.8% 0.0%, 80.3% 0.0%, 100.0% 31.0%, 100.0% 62.1%, 75.9% 100.0%, 14.6% 100.0%, 0.0% 77.0%, 0.0% 13.8%)", "--safe-l": "5.7cqw", "--safe-r": "15.2cqw" } as CSSProperties,
  ],
  "inferno": [
    { left: "3.26%", top: "84.77%", width: "19.01%", height: "8.79%", clipPath: "polygon(20.5% 0.0%, 91.1% 0.0%, 100.0% 14.4%, 100.0% 84.4%, 90.4% 100.0%, 22.6% 100.0%, 0.0% 63.3%, 0.0% 33.3%)", "--safe-l": "14.6cqw", "--safe-r": "5.0cqw" } as CSSProperties,
    { left: "24.74%", top: "85.16%", width: "16.67%", height: "8.40%", clipPath: "polygon(12.5% 0.0%, 80.5% 0.0%, 100.0% 29.1%, 100.0% 73.3%, 82.0% 100.0%, 14.1% 100.0%, 0.0% 79.1%, 0.0% 18.6%)", "--safe-l": "5.0cqw", "--safe-r": "11.2cqw" } as CSSProperties,
    { left: "58.46%", top: "85.16%", width: "16.67%", height: "8.40%", clipPath: "polygon(19.5% 0.0%, 87.5% 0.0%, 100.0% 18.6%, 100.0% 79.1%, 85.9% 100.0%, 18.0% 100.0%, 0.0% 73.3%, 0.0% 29.1%)", "--safe-l": "11.2cqw", "--safe-r": "5.0cqw" } as CSSProperties,
    { left: "77.60%", top: "84.77%", width: "19.01%", height: "8.79%", clipPath: "polygon(8.9% 0.0%, 79.5% 0.0%, 100.0% 33.3%, 100.0% 63.3%, 77.4% 100.0%, 9.6% 100.0%, 0.0% 84.4%, 0.0% 14.4%)", "--safe-l": "5.0cqw", "--safe-r": "14.6cqw" } as CSSProperties,
  ],
  "volt": [
    { left: "4.30%", top: "84.67%", width: "19.01%", height: "9.67%", clipPath: "polygon(24.7% 0.0%, 84.2% 0.0%, 100.0% 23.2%, 100.0% 78.8%, 85.6% 100.0%, 24.7% 100.0%, 0.0% 63.6%, 0.0% 36.4%)", "--safe-l": "16.6cqw", "--safe-r": "7.7cqw" } as CSSProperties,
    { left: "25.39%", top: "84.18%", width: "17.45%", height: "10.16%", clipPath: "polygon(11.9% 0.0%, 88.8% 0.0%, 100.0% 14.4%, 100.0% 79.8%, 84.3% 100.0%, 15.7% 100.0%, 0.0% 79.8%, 0.0% 15.4%)", "--safe-l": "5.0cqw", "--safe-r": "5.0cqw" } as CSSProperties,
    { left: "57.03%", top: "84.18%", width: "17.45%", height: "10.16%", clipPath: "polygon(11.2% 0.0%, 88.1% 0.0%, 100.0% 15.4%, 100.0% 79.8%, 84.3% 100.0%, 15.7% 100.0%, 0.0% 79.8%, 0.0% 14.4%)", "--safe-l": "5.0cqw", "--safe-r": "5.0cqw" } as CSSProperties,
    { left: "76.56%", top: "84.67%", width: "19.01%", height: "9.67%", clipPath: "polygon(15.8% 0.0%, 75.3% 0.0%, 100.0% 36.4%, 100.0% 63.6%, 75.3% 100.0%, 14.4% 100.0%, 0.0% 78.8%, 0.0% 23.2%)", "--safe-l": "7.7cqw", "--safe-r": "16.6cqw" } as CSSProperties,
  ],
  "secret": [
    { left: "4.69%", top: "87.89%", width: "18.23%", height: "7.03%", clipPath: "polygon(22.1% 0.0%, 88.6% 0.0%, 100.0% 22.2%, 100.0% 75.0%, 87.1% 100.0%, 22.9% 100.0%, 0.0% 55.6%, 0.0% 43.1%)", "--safe-l": "17.1cqw", "--safe-r": "6.4cqw" } as CSSProperties,
    { left: "25.78%", top: "87.89%", width: "18.23%", height: "7.03%", clipPath: "polygon(10.7% 0.0%, 77.9% 0.0%, 100.0% 43.1%, 100.0% 56.9%, 77.9% 100.0%, 12.1% 100.0%, 0.0% 76.4%, 0.0% 20.8%)", "--safe-l": "5.7cqw", "--safe-r": "17.1cqw" } as CSSProperties,
    { left: "55.86%", top: "87.89%", width: "18.23%", height: "7.03%", clipPath: "polygon(22.1% 0.0%, 89.3% 0.0%, 100.0% 20.8%, 100.0% 76.4%, 87.9% 100.0%, 22.1% 100.0%, 0.0% 56.9%, 0.0% 43.1%)", "--safe-l": "17.1cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "76.95%", top: "87.89%", width: "18.23%", height: "7.03%", clipPath: "polygon(11.4% 0.0%, 77.9% 0.0%, 100.0% 43.1%, 100.0% 55.6%, 77.1% 100.0%, 12.9% 100.0%, 0.0% 75.0%, 0.0% 22.2%)", "--safe-l": "6.4cqw", "--safe-r": "17.1cqw" } as CSSProperties,
  ],
  "op": [
    { left: "2.60%", top: "87.89%", width: "18.36%", height: "8.98%", clipPath: "polygon(18.4% 0.0%, 82.3% 0.0%, 100.0% 27.2%, 100.0% 78.3%, 85.8% 100.0%, 21.3% 100.0%, 0.0% 67.4%, 0.0% 28.3%)", "--safe-l": "12.1cqw", "--safe-r": "10.0cqw" } as CSSProperties,
    { left: "23.05%", top: "88.48%", width: "16.80%", height: "8.40%", clipPath: "polygon(15.5% 0.0%, 84.5% 0.0%, 100.0% 23.3%, 100.0% 76.7%, 84.5% 100.0%, 15.5% 100.0%, 0.0% 76.7%, 0.0% 23.3%)", "--safe-l": "7.3cqw", "--safe-r": "7.3cqw" } as CSSProperties,
    { left: "60.03%", top: "88.48%", width: "16.80%", height: "8.40%", clipPath: "polygon(15.5% 0.0%, 84.5% 0.0%, 100.0% 23.3%, 100.0% 76.7%, 84.5% 100.0%, 15.5% 100.0%, 0.0% 76.7%, 0.0% 23.3%)", "--safe-l": "7.3cqw", "--safe-r": "7.3cqw" } as CSSProperties,
    { left: "78.91%", top: "87.89%", width: "18.36%", height: "8.98%", clipPath: "polygon(17.7% 0.0%, 81.6% 0.0%, 100.0% 28.3%, 100.0% 67.4%, 78.7% 100.0%, 14.2% 100.0%, 0.0% 78.3%, 0.0% 27.2%)", "--safe-l": "10.0cqw", "--safe-r": "12.1cqw" } as CSSProperties,
  ],
  "mystery-nature": [
    { left: "4.69%", top: "84.57%", width: "18.49%", height: "7.52%", clipPath: "polygon(23.2% 0.0%, 88.7% 0.0%, 100.0% 20.8%, 100.0% 76.6%, 87.3% 100.0%, 24.6% 100.0%, 0.0% 54.5%, 0.0% 42.9%)", "--safe-l": "17.7cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "25.26%", top: "84.57%", width: "16.15%", height: "7.52%", clipPath: "polygon(12.9% 0.0%, 84.7% 0.0%, 100.0% 24.7%, 100.0% 66.2%, 79.0% 100.0%, 14.5% 100.0%, 0.0% 76.6%, 0.0% 20.8%)", "--safe-l": "5.8cqw", "--safe-r": "12.3cqw" } as CSSProperties,
    { left: "58.46%", top: "84.57%", width: "16.15%", height: "7.52%", clipPath: "polygon(15.3% 0.0%, 87.1% 0.0%, 100.0% 20.8%, 100.0% 76.6%, 85.5% 100.0%, 21.0% 100.0%, 0.0% 66.2%, 0.0% 24.7%)", "--safe-l": "12.3cqw", "--safe-r": "5.8cqw" } as CSSProperties,
    { left: "76.69%", top: "84.57%", width: "18.49%", height: "7.52%", clipPath: "polygon(11.3% 0.0%, 76.8% 0.0%, 100.0% 42.9%, 100.0% 54.5%, 75.4% 100.0%, 12.7% 100.0%, 0.0% 76.6%, 0.0% 20.8%)", "--safe-l": "5.7cqw", "--safe-r": "17.7cqw" } as CSSProperties,
  ],
  "king": [
    { left: "5.34%", top: "85.74%", width: "18.49%", height: "9.08%", clipPath: "polygon(21.1% 0.0%, 87.3% 0.0%, 100.0% 19.4%, 100.0% 77.4%, 85.2% 100.0%, 20.4% 100.0%, 0.0% 68.8%, 0.0% 32.3%)", "--safe-l": "13.5cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "26.30%", top: "85.94%", width: "19.92%", height: "8.89%", clipPath: "polygon(11.8% 0.0%, 73.2% 0.0%, 100.0% 45.1%, 100.0% 76.9%, 86.3% 100.0%, 13.7% 100.0%, 0.0% 76.9%, 0.0% 19.8%)", "--safe-l": "5.7cqw", "--safe-r": "20.0cqw" } as CSSProperties,
    { left: "53.65%", top: "85.94%", width: "19.92%", height: "8.89%", clipPath: "polygon(26.8% 0.0%, 88.2% 0.0%, 100.0% 19.8%, 100.0% 76.9%, 86.3% 100.0%, 13.7% 100.0%, 0.0% 76.9%, 0.0% 45.1%)", "--safe-l": "20.0cqw", "--safe-r": "5.7cqw" } as CSSProperties,
    { left: "76.04%", top: "85.74%", width: "18.49%", height: "9.08%", clipPath: "polygon(12.7% 0.0%, 78.9% 0.0%, 100.0% 32.3%, 100.0% 68.8%, 79.6% 100.0%, 14.8% 100.0%, 0.0% 77.4%, 0.0% 19.4%)", "--safe-l": "5.7cqw", "--safe-r": "13.5cqw" } as CSSProperties,
  ],
};

export function petCareSlots(petNo: number, variationNo: number, variation: string) {
  const key = petCollectionCardFrameKey(petNo, variationNo, variation);
  return SLOTS[key.startsWith("mystery-") ? "mystery-nature" : key] ?? SLOTS.nature;
}
