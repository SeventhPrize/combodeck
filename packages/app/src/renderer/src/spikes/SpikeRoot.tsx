// Throwaway spike code (milestone M0). Not product code: findings go to docs/decisions/.
import { SpikeS1 } from './SpikeS1.tsx';
import { SpikeS2 } from './SpikeS2.tsx';
import { SpikeS3 } from './SpikeS3.tsx';
import { SpikeS4 } from './SpikeS4.tsx';
import './spikes.css';

export default function SpikeRoot({ spike }: { spike: string }) {
  if (spike === 's1') return <SpikeS1 />;
  if (spike === 's2') return <SpikeS2 />;
  if (spike === 's3') return <SpikeS3 />;
  if (spike === 's4') return <SpikeS4 />;
  return <p>Unknown spike: {spike}</p>;
}
