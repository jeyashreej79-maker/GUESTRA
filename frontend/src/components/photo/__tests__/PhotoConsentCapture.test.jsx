import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as photoService from "../../../services/photoService";
import { CameraCapture } from "../CameraCapture";
import { PhotoConsentGuard } from "../PhotoConsentGuard";
import { VisitorPhotoPanel } from "../VisitorPhotoPanel";

vi.mock("../../../services/photoService", () => ({
  getVisitorPhotoMeta: vi.fn(),
  fetchVisitorPhotoBlob: vi.fn(),
  uploadVisitorPhoto: vi.fn(),
  deleteVisitorPhoto: vi.fn(),
}));

describe("GUESTRA Consent-Based Photo Capture", () => {
  let getUserMediaMock;

  beforeEach(() => {
    vi.clearAllMocks();
    getUserMediaMock = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: vi.fn() }],
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps camera disabled and never calls getUserMedia when photo_consent is false", () => {
    render(
      <PhotoConsentGuard photoConsent={false} canCapture>
        {() => <CameraCapture onUploadPhoto={vi.fn()} />}
      </PhotoConsentGuard>
    );

    expect(screen.getByText(/Camera Disabled — Photo Consent Not Granted/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open Camera for Consented Capture/i })
    ).not.toBeInTheDocument();
    expect(getUserMediaMock).not.toHaveBeenCalled();
  });

  it("shows consent status first, opens camera only on explicit click, and handles camera permission denial with manual fallback", async () => {
    const user = userEvent.setup();
    getUserMediaMock.mockRejectedValueOnce(new Error("NotAllowedError"));
    const onUpload = vi.fn().mockResolvedValue(undefined);

    render(
      <PhotoConsentGuard photoConsent canCapture>
        {({ onCloseCamera }) => (
          <CameraCapture onUploadPhoto={onUpload} onClose={onCloseCamera} />
        )}
      </PhotoConsentGuard>
    );

    // Consent status displayed before opening camera; camera is NOT started automatically
    expect(screen.getByText(/Explicit Photo Consent Granted/i)).toBeInTheDocument();
    expect(getUserMediaMock).not.toHaveBeenCalled();

    // Explicit click opens camera -> permission denied -> manual fallback shown
    await user.click(screen.getByRole("button", { name: /Open Camera for Consented Capture/i }));
    await waitFor(() => expect(getUserMediaMock).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/Camera permission was denied or no camera was detected/i)
    ).toBeInTheDocument();

    // Upload via manual fallback
    globalThis.URL.createObjectURL = vi.fn(() => "blob:mock-preview");
    globalThis.URL.revokeObjectURL = vi.fn();

    const fileInput = screen.getByLabelText(/Manual Photo Upload Fallback/i);
    const fakePhoto = new File(["img-bytes"], "badge.jpg", { type: "image/jpeg" });
    await user.upload(fileInput, fakePhoto);

    await user.click(screen.getByRole("button", { name: /Save Consented Photo/i }));
    expect(onUpload).toHaveBeenCalledWith(fakePhoto, "badge.jpg");
  });

  it("loads stored photo with retention period and deletes it via VisitorPhotoPanel", async () => {
    const user = userEvent.setup();
    globalThis.URL.createObjectURL = vi.fn(() => "blob:stored-photo");
    globalThis.URL.revokeObjectURL = vi.fn();

    photoService.getVisitorPhotoMeta.mockResolvedValue({
      visitor_id: "vis-1",
      photo_consent: true,
      retention: {
        has_photo: true,
        retention_days: 30,
        expires_at: "2027-01-10T10:00:00Z",
      },
    });
    photoService.fetchVisitorPhotoBlob.mockResolvedValue(new Blob(["abc"], { type: "image/jpeg" }));
    photoService.deleteVisitorPhoto.mockResolvedValue({ photo_deleted: true });

    render(<VisitorPhotoPanel visitorId="vis-1" photoConsent canManagePhoto />);

    expect(await screen.findByText(/Retention: 30 days/i)).toBeInTheDocument();
    expect(await screen.findByAltText(/Stored consented visitor/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Delete Photo/i }));
    await waitFor(() => {
      expect(photoService.deleteVisitorPhoto).toHaveBeenCalledWith("vis-1");
    });
  });
});
