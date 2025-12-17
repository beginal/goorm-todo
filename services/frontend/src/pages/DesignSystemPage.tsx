import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { Card, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PaperPlaneRight, Trash, Pencil } from 'phosphor-react';

export function DesignSystemPage() {
  return (
    <div className="min-h-screen bg-gray-50 p-8 space-y-12">
      <header className="mb-8 border-b pb-4">
        <h1 className="text-3xl font-bold text-text-primary">Design System</h1>
        <p className="text-text-secondary mt-2">Core components and style guide for Home Todo Memo.</p>
      </header>

      {/* Colors Section */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Colors</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
           <ColorCard name="Primary" className="bg-primary text-primary-foreground" />
           <ColorCard name="Secondary" className="bg-surface text-text-primary" />
           <ColorCard name="Danger" className="bg-danger text-white" />
           <ColorCard name="Success" className="bg-success text-white" />
           <ColorCard name="Warning" className="bg-warning text-white" />
        </div>
      </section>

      {/* Buttons Section */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Buttons</h2>
        <Card>
          <CardContent className="p-6 space-y-4">
             <div className="flex flex-wrap gap-4 items-center">
                <Button>Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">Danger</Button>
                <Button variant="outline">Outline</Button>
                <Button disabled>Disabled</Button>
                <Button isLoading>Loading</Button>
             </div>
             <div className="flex flex-wrap gap-4 items-center">
                <Button size="sm">Small</Button>
                <Button size="md">Medium</Button>
                <Button size="lg">Large</Button>
                <Button size="icon"><Pencil weight="bold"/></Button>
             </div>
             <div className="flex flex-wrap gap-4 items-center">
                <Button className="gap-2">With Icon <PaperPlaneRight weight="bold"/></Button>
                <Button variant="danger" className="gap-2"><Trash weight="bold"/> Delete</Button>
             </div>
          </CardContent>
        </Card>
      </section>

      {/* Inputs Section */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Inputs</h2>
        <Card>
           <CardContent className="p-6 grid gap-4 max-w-md">
              <Input placeholder="Default Input" />
              <Input placeholder="Error Input" error />
              <Input placeholder="Disabled Input" disabled />
              <Textarea placeholder="Textarea (Auto-resize)" minRows={3} />
           </CardContent>
        </Card>
      </section>

      {/* Badges Section */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Badges</h2>
        <Card>
           <CardContent className="p-6 flex gap-2">
              <Badge>Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="destructive">Destructive</Badge>
              <Badge variant="outline">Outline</Badge>
           </CardContent>
        </Card>
      </section>
    </div>
  );
}

function ColorCard({ name, className }: { name: string, className: string }) {
  return (
    <div className={`h-24 rounded-lg flex items-center justify-center shadow-sm border ${className}`}>
      <span className="font-medium">{name}</span>
    </div>
  );
}
