import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServiceCatalogPage } from '../pages/ServiceCatalogPage';
import { CommandPalette } from '../components/common/CommandPalette';

describe('StackPilot AWS-Style Cloud Console UI', () => {
  it('displays AWS services immediately without any login gate', () => {
    render(
      <MemoryRouter>
        <ServiceCatalogPage />
      </MemoryRouter>
    );

    expect(screen.getByText('AWS Cloud Services Catalog')).toBeInTheDocument();
    expect(screen.getAllByText('Amazon EC2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amazon S3').length).toBeGreaterThan(0);
    expect(screen.getAllByText('AWS IAM').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amazon VPC').length).toBeGreaterThan(0);
    expect(screen.getAllByText('AWS Lambda').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amazon RDS').length).toBeGreaterThan(0);
  });

  it('debounces and filters services when typing in the search bar', async () => {
    render(
      <MemoryRouter>
        <ServiceCatalogPage />
      </MemoryRouter>
    );

    const input = screen.getByLabelText('Filter AWS services');
    fireEvent.change(input, { target: { value: 'Kubernetes' } });
    await waitFor(() => {
      expect(screen.getByText('Amazon EKS')).toBeInTheDocument();
      expect(screen.queryByText('Amazon S3')).not.toBeInTheDocument();
    });
  });

  it('paginates the service catalog directory', () => {
    render(
      <MemoryRouter>
        <ServiceCatalogPage />
      </MemoryRouter>
    );

    expect(screen.getByLabelText('Next page')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Next page'));
    expect(screen.getByText('25–48')).toBeInTheDocument();
  });

  it('allows bookmarking a service as a favourite', () => {
    render(
      <MemoryRouter>
        <ServiceCatalogPage />
      </MemoryRouter>
    );

    const favBtn = screen.getByLabelText('Add Amazon EC2 to favourites');
    fireEvent.click(favBtn);
    expect(screen.getByText('Favourites')).toBeInTheDocument();
    expect(screen.getByLabelText('Remove Amazon EC2 from favourites')).toBeInTheDocument();
  });

  it('toggles between grid and list directory views', () => {
    render(
      <MemoryRouter>
        <ServiceCatalogPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByLabelText('List view'));
    expect(screen.getAllByText('Availability').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText('Grid view'));
    expect(screen.getAllByText('Amazon EC2').length).toBeGreaterThan(0);
  });

  it('renders and filters the Command Palette (Cmd+K)', async () => {
    render(
      <MemoryRouter>
        <CommandPalette open={true} onClose={() => {}} onToggleTheme={() => {}} theme="light" />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Jump to a service/i);
    fireEvent.change(input, { target: { value: 'DynamoDB' } });
    await waitFor(() => {
      expect(screen.getByText('Amazon DynamoDB')).toBeInTheDocument();
    });
  });
});
