// 404 page for an unknown call id.
import Link from "next/link";

/**
 * Renders the 404 page.
 */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-5xl text-sm">
      <h1 className="mb-2 text-2xl leading-tight">No such call</h1>
      <p className="text-muted">
        Nothing is processed under that id.{" "}
        <Link href="/" className="underline underline-offset-2">Back to the library</Link>.
      </p>
    </div>
  );
}
