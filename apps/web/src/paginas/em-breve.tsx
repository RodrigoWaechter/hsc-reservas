import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function PaginaEmBreve({ marco, titulo }: { marco: string; titulo: string }): ReactNode {
  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader className="text-center">
          <CardTitle>{titulo}</CardTitle>
          <CardDescription>
            Esta tela será implementada no marco {marco} do plano de desenvolvimento.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center">
          <Button variant="outline" render={<Link to="/" />}>
            <ArrowLeft className="size-4" />
            Voltar ao início
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
