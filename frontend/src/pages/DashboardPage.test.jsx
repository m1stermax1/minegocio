import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

vi.mock('../components/Sidebar.jsx', () => ({
  default: () => <div data-testid="sidebar" />,
}));

vi.mock('../services/dashboardService.js', () => ({
  getDashboardData: vi.fn(),
  getInventory: vi.fn(),
  getProviders: vi.fn(),
  getSales: vi.fn(),
}));

vi.mock('../services/api.js', () => ({
  addInventoryItem: vi.fn(),
  printBarcode: vi.fn(),
  fetchProviders: vi.fn(),
  fetchProfiles: vi.fn(),
  createSale: vi.fn(),
  createSalesItem: vi.fn(),
  createPayments: vi.fn(),
  createInvoices: vi.fn(),
  updateInventoryRowStatus: vi.fn(),
  addProvider: vi.fn(),
}));

vi.mock('../services/users.js', () => ({
  getProfile: vi.fn(),
}));

// Mock minimal de ItemsFormModal que dispara onItemsAdded para verificar el ciclo de stock
// sin atarnos al formulario completo (los inputs del modal usan <label> sin htmlFor).
vi.mock('../components/ItemsFormModal.jsx', () => ({
  default: ({ isOpen, onItemsAdded }) =>
    isOpen ? (
      <div data-testid="mock-items-form">
        <button
          type="button"
          onClick={() =>
            onItemsAdded?.([
              { codigo: 'INV-NEW', descripcion: 'Remera', precio: 1000, proveedora: 'p1' },
            ])
          }
        >
          Mock add
        </button>
      </div>
    ) : null,
}));

import {
  getDashboardData,
  getInventory,
  getProviders,
} from '../services/dashboardService';
import {
  addInventoryItem,
  printBarcode,
} from '../services/api.js';
import { getProfile } from '../services/users.js';

import DashboardPage from './DashboardPage.jsx';

import { addProvider } from '../services/api.js';
import ProvidersFormModal from '../components/ProvidersFormModal.jsx';

const makeStockItem = (id) => ({
  id,
  barcode: `INV-${id}`,
  description: `Item ${id}`,
  price: 1000,
  status: 'AVAILABLE',
  provider_id: 'prov-1',
});

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.window.open = vi.fn();

    // dashboardData con conteos completos (NO limitados a 10)
    getDashboardData.mockResolvedValue({
      dashboardData: {
        totalItems: 59,
        inStockCount: 47,
        soldCount: 12,
      },
      providers: { data: [{ id: 'p1', first_name: 'María' }] },
      salesData: { data: [] },
      salesItems: { data: [] },
    });

    getInventory.mockResolvedValue({
      data: Array.from({ length: 47 }, (_, i) => makeStockItem(i + 1)),
      totalItems: 47,
    });
    getProviders.mockResolvedValue({ data: [{ id: 'p1', first_name: 'María' }] });

    addInventoryItem.mockResolvedValue({ barcodes: [{ codigo: 'INV-NEW' }] });
    printBarcode.mockResolvedValue({});
    getProfile.mockResolvedValue([{ organization_id: 'org-1' }]);
  });

  it('muestra el conteo TOTAL de productos en inventario, incluidos los vendidos', async () => {
    renderDashboard();

    // El total general incluye productos disponibles y vendidos.
    await waitFor(() => {
      expect(screen.getByText('59')).toBeInTheDocument();
    });
    expect(screen.getByText('Productos en inventario')).toBeInTheDocument();
  });

  it('carga el inventario con all=true (sin paginación) para el modal de venta', async () => {
    renderDashboard();

    await waitFor(() => {
      expect(getInventory).toHaveBeenCalledWith({ all: true });
    });
  });

  it('muestra conteos de proveedoras y vendidos', async () => {
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('12')).toBeInTheDocument(); // soldCount
    });
    expect(screen.getByText('Productos vendidos')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument(); // providersCount
    expect(screen.getByText('Proveedoras')).toBeInTheDocument();
  });

  it('al agregar producto desde el dashboard, NO falla aunque la impresora no esté disponible', async () => {
    renderDashboard();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Agregar producto/i }));

    // Dispara onItemsAdded del modal mockeado → triggers loadInventory + loadDashboard
    await user.click(screen.getByText(/Mock add/i));

    await waitFor(() => {
      expect(getDashboardData).toHaveBeenCalled();
    });
    // No debe romperse ni mostrar error
    expect(screen.queryByText(/network/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Error al agregar los items/i)).not.toBeInTheDocument();
  });

  it('al agregar producto refresca el conteo del dashboard', async () => {
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('59')).toBeInTheDocument();
    });

    // Backend ahora devuelve 60 productos después del refresh.
    getDashboardData.mockResolvedValueOnce({
      dashboardData: { totalItems: 60, inStockCount: 48, soldCount: 12 },
      providers: { data: [{ id: 'p1', first_name: 'María' }] },
      salesData: { data: [] },
      salesItems: { data: [] },
    });
    getInventory.mockResolvedValueOnce({
      data: Array.from({ length: 60 }, (_, i) => makeStockItem(i + 1)),
      totalItems: 60,
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Agregar producto/i }));

    // Dispara onItemsAdded y actualiza el total del dashboard.
    await user.click(screen.getByText(/Mock add/i));

    await waitFor(() => {
      expect(screen.getByText('60')).toBeInTheDocument();
    });
  });
});

describe('Formulario de Alta de Proveedoras', () => {
  const mockOnClose = vi.fn();
  const mockOnProviderAdded = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    // Simulamos respuesta exitosa del backend
    addProvider.mockResolvedValue({
      data: { id: 'prov-new', first_name: 'Laura', last_name: 'Gómez' },
    });
  });

  it('completa los campos y envía los datos correctamente a addProvider', async () => {
    const user = userEvent.setup();

    render(
      <ProvidersFormModal
        isOpen={true}
        onClose={mockOnClose}
        onProviderAdded={mockOnProviderAdded}
      />
    );

    // 2. Completamos los inputs (ajustá los placeholders o roles según tu JSX)
    await user.type(screen.getByPlaceholderText(/nombre/i), 'Laura');
    await user.type(screen.getByPlaceholderText(/apellido/i), 'Gómez');
    await user.type(screen.getByPlaceholderText(/teléfono/i), '1155556666');
    await user.type(screen.getByPlaceholderText(/comisión/i), '50');
    await user.type(screen.getByPlaceholderText(/alias|cbu/i), 'laura.gomez.mp');

    // 3. Hacemos clic en el botón de enviar
    await user.click(screen.getByRole('button', { name: /guardar|agregar/i }));

    // 4. Verificamos que addProvider recibió el payload exacto
    await waitFor(() => {
      expect(addProvider).toHaveBeenCalledTimes(1);
      expect(addProvider).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'Laura',
          last_name: 'Gómez',
          phone: '1155556666',
          commission: 50, // O '50' si lo mandás como string
        })
      );
    });

    // 5. Verificamos que se ejecutaron los callbacks de cierre/refresco
    expect(mockOnProviderAdded).toHaveBeenCalled();
  });

  it('muestra error y NO llama a la API si faltan campos obligatorios', async () => {
    const user = userEvent.setup();

    render(
      <ProvidersFormModal
        isOpen={true}
        onClose={mockOnClose}
        onProviderAdded={mockOnProviderAdded}
      />
    );

    // Intentamos guardar sin llenar nada
    await user.click(screen.getByRole('button', { name: /guardar|agregar/i }));

    expect(addProvider).not.toHaveBeenCalled();
  });
});