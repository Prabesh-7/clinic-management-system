import Link from "next/link";
import type { ReactNode } from "react";

export default function PagesLayout({ children }: { children: ReactNode }) {
	return (
		<div className="flex min-h-screen flex-col">
			<header className="border-b border-border bg-card">
				<nav
					aria-label="Main navigation"
					className="mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-4"
				>
					<Link className="font-semibold text-foreground" href="/">
						Clinic Management System
					</Link>
					<div className="flex items-center gap-5">
						<Link
							className="text-sm text-muted-foreground hover:text-foreground"
							href="/login"
						>
							Sign in
						</Link>
						<Link
							className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
							href="/create-clinic"
						>
							Create a clinic
						</Link>
					</div>
				</nav>
			</header>

			<div className="flex-1">{children}</div>

			<footer className="border-t border-border bg-card">
				<div className="mx-auto w-full max-w-7xl px-6 py-5 text-sm text-muted-foreground">
					Clinic Management System
				</div>
			</footer>
		</div>
	);
}
