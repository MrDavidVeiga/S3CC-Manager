// RefPack (QFS) decompression for The Sims 3 DBPF resources.
//
// Adapted from the decompressor in Kitlith's sims3-rs
// (https://github.com/kitlith/sims3-rs, sims3-core/src/refpack/decompress.rs),
// which is heavily based on Ticki's LZ4 decoder (https://github.com/redox-os/tfs).
// Licensed under the MIT license:
// Copyright (c) 2016 Ticki, 2018 Kitlith. See THIRD-PARTY-NOTICES.md.
//
// Changes for the Manager: std error type instead of quick_error, slicing to the
// index's file size, and a check of the declared and expected output sizes.

use anyhow::{bail, Context, Result};
use byteorder::{BigEndian, ByteOrder};
use std::fmt;

/// An error representing invalid compressed data.
#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// Expected another byte, but none found.
    ExpectedAnotherByte,
    /// Deduplication offset out of bounds (not in buffer).
    OffsetOutOfBounds,
    /// The stream does not start with the RefPack magic byte.
    InvalidMagic,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Error::ExpectedAnotherByte => "Expected another byte, found none.",
            Error::OffsetOutOfBounds => {
                "The offset to copy is not contained in the decompressed buffer."
            }
            Error::InvalidMagic => "Invalid compression magic.",
        })
    }
}

impl std::error::Error for Error {}

enum Command {
    Normal {
        preceeding: usize,
        len: usize,
        offset: usize,
    },
    Stop {
        preceeding: usize,
    },
}

/// A refpack/qfs decoder for sections in DBPF files.
struct Decoder<'a> {
    input: &'a [u8],
    output: &'a mut Vec<u8>,
}

impl<'a> Decoder<'a> {
    #[inline]
    fn take_imp(input: &mut &'a [u8], n: usize) -> Result<&'a [u8], Error> {
        if input.len() < n {
            Err(Error::ExpectedAnotherByte)
        } else {
            let res = Ok(&input[..n]);
            *input = &input[n..];
            res
        }
    }

    fn take(&mut self, n: usize) -> Result<&[u8], Error> {
        Self::take_imp(&mut self.input, n)
    }

    fn output(output: &mut Vec<u8>, buf: &[u8]) {
        output.extend_from_slice(buf);
    }

    /// Copy an already decompressed run; copies may overlap themselves.
    fn duplicate(&mut self, start: usize, match_length: usize) {
        for i in start..start + match_length {
            let b = self.output[i];
            self.output.push(b);
        }
    }

    fn read_command(&mut self) -> Result<Command, Error> {
        let first = *self.input.first().ok_or(Error::ExpectedAnotherByte)?;
        if first & (1 << 7) == 0 {
            // 2 bytes: 0OOLLLPP OOOOOOOO
            let cmd = self.take(2)?;
            Ok(Command::Normal {
                preceeding: cmd[0] as usize & 3,
                len: ((cmd[0] as usize & 0b0001_1100) >> 2) + 3,
                offset: ((cmd[0] as usize & 0b0110_0000) << 3) + cmd[1] as usize,
            })
        } else if first & (1 << 6) == 0 {
            // 3 bytes: 10LLLLLL PPOOOOOO OOOOOOOO
            let cmd = self.take(3)?;
            Ok(Command::Normal {
                preceeding: (cmd[1] as usize & 0b1100_0000) >> 6,
                len: (cmd[0] as usize & 0b0011_1111) + 4,
                offset: ((cmd[1] as usize & 0b0011_1111) << 8) + cmd[2] as usize,
            })
        } else if first & (1 << 5) == 0 {
            // 4 bytes: 110OLLPP OOOOOOOO OOOOOOOO LLLLLLLL
            let cmd = self.take(4)?;
            Ok(Command::Normal {
                preceeding: cmd[0] as usize & 0b0000_0011,
                len: ((cmd[0] as usize & 0b0000_1100) << 6) + cmd[3] as usize + 5,
                offset: ((cmd[0] as usize & 0b0001_0000) << 12)
                    + ((cmd[1] as usize) << 8)
                    + cmd[2] as usize,
            })
        } else {
            // 1 byte: 111PPPPP
            let cmd = self.take(1)?[0];
            if (cmd & 0b0001_1100) == 0b0001_1100 {
                Ok(Command::Stop {
                    preceeding: cmd as usize & 0b0000_0011,
                })
            } else {
                Ok(Command::Normal {
                    preceeding: ((cmd as usize & 0b0001_1111) + 1) << 2,
                    len: 0,
                    offset: 0,
                })
            }
        }
    }

    /// Read the header and every command; returns the declared output size.
    fn complete(&mut self) -> Result<usize, Error> {
        let flags = self.take(1)?[0];
        let magic = self.take(1)?[0];
        if magic != 0xFB {
            return Err(Error::InvalidMagic);
        }

        let large = (flags & (1 << 7)) != 0;
        let compressed_size_present = (flags & 1) != 0;
        if compressed_size_present {
            self.take(if large { 4 } else { 3 })?;
        }
        let decompressed_size = if large {
            BigEndian::read_u32(self.take(4)?)
        } else {
            BigEndian::read_u24(self.take(3)?)
        } as usize;

        self.output.reserve_exact(decompressed_size);

        while !self.input.is_empty() {
            match self.read_command()? {
                Command::Normal {
                    preceeding,
                    len,
                    offset,
                } => {
                    Self::output(self.output, Self::take_imp(&mut self.input, preceeding)?);
                    if len == 0 {
                        continue;
                    }
                    let start = self.output.len().wrapping_sub(offset + 1);
                    if start < self.output.len() {
                        self.duplicate(start, len);
                    } else {
                        return Err(Error::OffsetOutOfBounds);
                    }
                }
                Command::Stop { preceeding } => {
                    Self::output(self.output, Self::take_imp(&mut self.input, preceeding)?);
                    break;
                }
            }
        }
        Ok(decompressed_size)
    }
}

/// Decompress all bytes of `input`.
pub fn decompress(input: &[u8]) -> Result<Vec<u8>, Error> {
    let mut output = Vec::new();
    Decoder {
        input,
        output: &mut output,
    }
    .complete()?;
    Ok(output)
}

/// Decompress one DBPF resource whose index declares `file_size` bytes on disk
/// and `mem_size` bytes once decompressed.
pub fn uncompress_stream(input: &[u8], file_size: usize, mem_size: usize) -> Result<Vec<u8>> {
    if input.len() < file_size {
        bail!("input shorter than declared file_size");
    }
    let input = &input[..file_size];
    let mut output = Vec::new();
    let declared = Decoder {
        input,
        output: &mut output,
    }
    .complete()
    .context("RefPack decompression failed")?;
    if declared != mem_size {
        bail!("resource indicates uncompressed size 0x{declared:X} but index says 0x{mem_size:X}");
    }
    if output.len() != mem_size {
        bail!(
            "decompressed {} bytes but index says {} bytes",
            output.len(),
            mem_size
        );
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn literal_and_copy_commands_round_trip() {
        // Header: flags 0x10, magic 0xFB, size 0x00000A (10 bytes).
        // 0xE0 = literal block of 4 bytes "abcd"; 0x0C 0x03 = copy 6 bytes from
        // offset 4 with no literals ("abcdab"); 0xFC = stop.
        let stream = [
            0x10, 0xFB, 0x00, 0x00, 0x0A, 0xE0, b'a', b'b', b'c', b'd', 0x0C, 0x03, 0xFC,
        ];
        let out = uncompress_stream(&stream, stream.len(), 10).unwrap();
        assert_eq!(out, b"abcdabcdab");
    }

    #[test]
    fn rejects_wrong_magic_and_size() {
        assert_eq!(decompress(&[0x10, 0x00, 0, 0, 1]), Err(Error::InvalidMagic));
        let stream = [0x10, 0xFB, 0x00, 0x00, 0x04, 0xE0, 1, 2, 3, 4, 0xFC];
        assert!(uncompress_stream(&stream, stream.len(), 5).is_err());
    }

    #[test]
    fn rejects_offset_before_start() {
        // Copy command with nothing decompressed yet.
        let stream = [0x10, 0xFB, 0x00, 0x00, 0x03, 0x00, 0x05, 0xFC];
        assert_eq!(decompress(&stream), Err(Error::OffsetOutOfBounds));
    }
}
