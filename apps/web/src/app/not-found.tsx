import Link from 'next/link';
import { Empty } from '@/components/common/feedback';
export default function NotFound() {
  return (
    <Empty title="This page could not be found" description="Return to your operations overview.">
      <Link className="button button-primary" href="/">
        Open overview
      </Link>
    </Empty>
  );
}
