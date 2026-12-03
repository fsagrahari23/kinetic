'use client'
import {
  Avatar, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, Logo, ThemeToggle, cn,
} from '@kinetic/ui'
import { BookOpen, Cpu, History, LayoutDashboard, LogOut, Menu, Server, UserRound, Zap } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useMe, useSignOut } from '@/hooks'

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/rent', label: 'Rent a GPU', icon: Zap },
  { href: '/host', label: 'Host a node', icon: Server },
  { href: '/docs', label: 'Docs', icon: BookOpen },
]

export function SiteHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const { data: me, isLoading } = useMe()
  const signOut = useSignOut()
  const nav = NAV

  const handleSignOut = async () => {
    await signOut.mutateAsync()
    router.replace('/login')
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="rounded-md" aria-label="Kinetic home">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {nav.map(({ href, label }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  active ? 'bg-surface-2 text-fg' : 'text-fg-muted hover:text-fg',
                )}
              >
                {label}
              </Link>
            )
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle className="hidden sm:inline-flex" />

          {/* Mobile navigation */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
                <Menu />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {nav.map(({ href, label, icon: Icon }) => (
                <DropdownMenuItem key={href} asChild>
                  <Link href={href}><Icon />{label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {isLoading ? (
            <div className="size-8" />
          ) : me ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="rounded-full cursor-pointer" aria-label="Account menu">
                  <Avatar name={me.email} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>
                  <span className="block truncate text-sm text-fg">{me.email}</span>
                  <span className="text-xs text-fg-subtle">
                    Quota: {me.max_vram_gb} GB VRAM · {me.max_cpu_cores} CPUs · {me.max_ram_gb} GB RAM
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><Link href="/dashboard"><Cpu />My session</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/sessions"><History />Session history</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/host"><Server />My machines</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/account"><UserRound />Account</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleSignOut}><LogOut />Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm"><Link href="/login">Sign in</Link></Button>
              <Button asChild size="sm"><Link href="/signup">Get started</Link></Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
