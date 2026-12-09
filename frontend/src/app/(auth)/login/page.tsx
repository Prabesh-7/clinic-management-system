export default function LoginPage() {
	return (
		<main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
			<div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
				{/* Logo */}
				<div className="mb-8 text-center">
					<div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-teal-600 text-xl font-bold text-white">
						D
					</div>

					<h1 className="text-2xl font-bold text-slate-900">Welcome Back</h1>

					<p className="mt-2 text-sm text-slate-500">
						Sign in to your dental clinic dashboard
					</p>
				</div>

				{/* Login Form */}
				<form className="space-y-5">
					<div>
						<label
							htmlFor="email"
							className="mb-2 block text-sm font-medium text-slate-700"
						>
							Email Address
						</label>
						<input
							id="email"
							type="email"
							placeholder="you@example.com"
							className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
						/>
					</div>

					<div>
						<label
							htmlFor="password"
							className="mb-2 block text-sm font-medium text-slate-700"
						>
							Password
						</label>
						<input
							id="password"
							type="password"
							placeholder="Enter your password"
							className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
						/>
					</div>

					<button
						type="button"
						className="w-full rounded-lg bg-teal-600 py-3 font-semibold text-white transition hover:bg-teal-700"
					>
						Sign In
					</button>
				</form>

				<p className="mt-8 text-center text-xs text-slate-400">
					© 2026 Dental Management System. All rights reserved.
				</p>
			</div>
		</main>
	);
}
