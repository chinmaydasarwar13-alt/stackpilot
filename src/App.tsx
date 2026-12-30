import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { CatalogSkeleton, ConsoleSkeleton } from './components/common/Skeleton';

// Code-split routes so consoles load on demand with zero-CLS skeleton loaders
const ServiceCatalogPage = lazy(() =>
  import('./pages/ServiceCatalogPage').then((m) => ({ default: m.ServiceCatalogPage }))
);
const ServiceOverviewPage = lazy(() =>
  import('./pages/ServiceOverviewPage').then((m) => ({ default: m.ServiceOverviewPage }))
);
const EC2Console = lazy(() =>
  import('./pages/consoles/EC2Console').then((m) => ({ default: m.EC2Console }))
);
const S3Console = lazy(() =>
  import('./pages/consoles/S3Console').then((m) => ({ default: m.S3Console }))
);
const IAMConsole = lazy(() =>
  import('./pages/consoles/IAMConsole').then((m) => ({ default: m.IAMConsole }))
);
const VPCConsole = lazy(() =>
  import('./pages/consoles/VPCConsole').then((m) => ({ default: m.VPCConsole }))
);
const LambdaConsole = lazy(() =>
  import('./pages/consoles/LambdaConsole').then((m) => ({ default: m.LambdaConsole }))
);
const RDSConsole = lazy(() =>
  import('./pages/consoles/RDSConsole').then((m) => ({ default: m.RDSConsole }))
);
const SQSSNSConsole = lazy(() =>
  import('./pages/consoles/SQSSNSConsole').then((m) => ({ default: m.SQSSNSConsole }))
);
const CloudWatchConsole = lazy(() =>
  import('./pages/consoles/CloudWatchConsole').then((m) => ({ default: m.CloudWatchConsole }))
);
const SecretsManagerConsole = lazy(() =>
  import('./pages/consoles/SecretsManagerConsole').then((m) => ({ default: m.SecretsManagerConsole }))
);
const ArchitectureBuilderPage = lazy(() =>
  import('./pages/ArchitectureBuilderPage').then((m) => ({ default: m.ArchitectureBuilderPage }))
);
const CliPage = lazy(() => import('./pages/CliPage').then((m) => ({ default: m.CliPage })));
const LabsPage = lazy(() => import('./pages/LabsPage').then((m) => ({ default: m.LabsPage })));
const SecurityChallengesPage = lazy(() =>
  import('./pages/SecurityChallengesPage').then((m) => ({ default: m.SecurityChallengesPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppShell>
        <Suspense fallback={<ConsoleSkeleton />}>
          <Routes>
            <Route
              path="/"
              element={
                <Suspense fallback={<CatalogSkeleton />}>
                  <ServiceCatalogPage />
                </Suspense>
              }
            />
            <Route path="/services/:serviceId" element={<ServiceOverviewPage />} />

            {/* Interactive AWS Consoles */}
            <Route path="/console/ec2" element={<EC2Console />} />
            <Route path="/console/s3" element={<S3Console />} />
            <Route path="/console/iam" element={<IAMConsole />} />
            <Route path="/console/vpc" element={<VPCConsole />} />
            <Route path="/console/lambda" element={<LambdaConsole />} />
            <Route path="/console/rds" element={<RDSConsole />} />
            <Route path="/console/messaging" element={<SQSSNSConsole />} />
            <Route path="/console/cloudwatch" element={<CloudWatchConsole />} />
            <Route path="/console/secrets-manager" element={<SecretsManagerConsole />} />

            {/* Core Platform Workspaces */}
            <Route path="/architecture" element={<ArchitectureBuilderPage />} />
            <Route path="/cli" element={<CliPage />} />
            <Route path="/labs" element={<LabsPage />} />
            <Route path="/devsecops" element={<SecurityChallengesPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AppShell>
    </BrowserRouter>
  );
};

export default App;
